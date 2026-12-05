import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {rasterizeSvg} from "../../core-renderer/src/vector-image.js";
import { mkdir,mkdtemp,copyFile,open,writeFile,unlink,stat,readFile } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable,Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { studioStateRoot } from "./studio-paths.js";
import { registeredStudioAsset,registeredStudioOutput,registerStudioAsset } from "./output-registry.js";
const execute=promisify(execFile);
export async function persistAssetCandidate(source:string,lane:string){
 const root=path.join(studioStateRoot(),"candidates",lane);await mkdir(root,{recursive:true});
 const directory=await mkdtemp(path.join(root,"take-")),temporary=path.join(directory,"input");
 const maxBytes=100*1024*1024;
 try{
  if(source.startsWith("/api/files/")||source.startsWith("/api/output/")){
   source=decodeURIComponent(source.replace(/^\/api\/(?:files|output)\//,""));
   if(!registeredStudioAsset(source)&&!registeredStudioOutput(source))throw new Error("素材尚未登记");
  }
  if(/^https?:\/\//i.test(source)){
   const response=await fetch(source,{signal:AbortSignal.timeout(60000)});
   if(!response.ok||!response.body)throw new Error("下载素材失败");
   if(Number(response.headers.get("content-length"))>maxBytes)throw new Error("素材不得超过100MB");
   let size=0;
   await pipeline(Readable.fromWeb(response.body as any),new Transform({transform(chunk,_encoding,callback){size+=chunk.length;callback(size>maxBytes?new Error("素材不得超过100MB"):null,chunk);}}),createWriteStream(temporary,{flags:"wx"}));
  }else if(source.startsWith("data:image/")){
   const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(source);
   if(!match||match[2].length>Math.ceil(maxBytes/3)*4+4)throw new Error("图片格式无效或超过100MB");
   const decoded=Buffer.from(match[2],"base64");if(decoded.length>maxBytes)throw new Error("图片超过100MB");await writeFile(temporary,decoded);
  }else{
   if(!path.isAbsolute(source)||/^[/\\]{2}/.test(source))throw new Error("请选择本机素材或完整HTTP地址");
   if((await stat(source)).size>maxBytes)throw new Error("素材不得超过100MB");
   await copyFile(source,temporary);
  }
  const header=Buffer.alloc(16),handle=await open(temporary,"r");try{await handle.read(header,0,16,0);}finally{await handle.close();}
  const extension=header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"png":
   header[0]===255&&header[1]===216&&header[2]===255?"jpg":
   header.toString("ascii",0,4)==="RIFF"&&header.toString("ascii",8,12)==="WEBP"?"webp":
   header.toString("ascii",4,8)==="ftyp"?"mp4":
   header.subarray(0,4).equals(Buffer.from([26,69,223,163]))?"webm":
   /^GIF8[79]a$/.test(header.toString("ascii",0,6))?"gif":
   /^(?:\ufeff)?\s*(?:<\?xml\b|<svg\b)/i.test((await readFile(temporary)).subarray(0,4096).toString("utf8"))?"svg":undefined;
  if(!extension)throw new Error("仅支持PNG、JPEG、WebP、GIF、SVG、MP4或WebM画面素材");
  const file=path.join(directory,"take."+extension);await copyFile(temporary,file);
  if(path.isAbsolute(source)){const attribution=await assetAttribution(source);if(attribution)await writeFile(path.join(directory,"attribution.json"),JSON.stringify({...attribution,file},null,2));}
  let usableFile=file,originalFile:string|undefined;
  if(extension==="svg"){usableFile=path.join(directory,"raster.png");await rasterizeSvg(file,usableFile);originalFile=file;}
  if(extension==="gif"){
   // Keep the animated source for download; use an H.264 copy in both renderers.
   usableFile=path.join(directory,"animation.mp4");
   await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",file,"-vf","scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,format=yuv420p","-an",...softwareH264Options(),"-movflags","+faststart",usableFile],{windowsHide:true,timeout:120000});originalFile=file;
  }
  const probe=JSON.parse((await execute(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_streams","-show_format","-of","json",usableFile],{windowsHide:true,timeout:60000})).stdout);
  if(!probe.streams.some((s:any)=>s.codec_type==="video"))throw new Error("素材没有可读取的画面");
  // Decode once before committing a usable take.
  await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-i",usableFile,"-frames:v","1","-f","null","-"],{windowsHide:true,timeout:60000});
  let lastFramePath:string|undefined;
  if(extension==="mp4"||extension==="webm"||extension==="gif"){
   lastFramePath=path.join(directory,"last-frame.png");
   await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-sseof","-1","-i",usableFile,"-an","-fps_mode","passthrough","-update","1",lastFramePath],{windowsHide:true,timeout:60000});
   registerStudioAsset(lastFramePath);
  }
  registerStudioAsset(usableFile);if(originalFile)registerStudioAsset(originalFile);
  return {file:usableFile,originalFile,originalUrl:originalFile?"/api/files/"+encodeURIComponent(originalFile):undefined,sourceFormat:extension,url:"/api/files/"+encodeURIComponent(usableFile),lastFramePath,lastFrameUrl:lastFramePath?"/api/files/"+encodeURIComponent(lastFramePath):undefined,width:probe.streams.find((s:any)=>s.codec_type==="video").width,height:probe.streams.find((s:any)=>s.codec_type==="video").height,duration:Number(probe.format.duration)||undefined};
 }finally{await unlink(temporary).catch(()=>{});}
}
export async function assetAttribution(file:string){
 try{
  const meta=path.join(path.dirname(file),"attribution.json");
  if((await stat(meta)).size>1024*1024)return undefined;
  return JSON.parse(await readFile(meta,"utf8"));
 }catch{return undefined;}
}

