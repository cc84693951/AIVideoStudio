import path from "node:path";
import {mkdir,mkdtemp,writeFile,rename,unlink,readFile,open,stat} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {pipeline} from "node:stream/promises";
import {Readable,Transform} from "node:stream";
import {createHash,randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {studioExportRoot} from "./studio-paths.js";
import {registerStudioOutput,registerStudioAsset} from "./output-registry.js";
const execute=promisify(execFile),inFlight=new Map<string,Promise<any>>();
export async function saveReplicatedClip(source:string,lane:string,projectId:string){
 const url=new URL(source);if(!["http:","https:"].includes(url.protocol)||url.username||url.password||source.length>16000)throw new Error("请输入有效视频HTTP地址，且不要包含账户密码");
 const digest=createHash("sha256").update(source).digest("hex"),key=lane+"/"+projectId+"/"+digest;
 const existing=inFlight.get(key);if(existing)return existing;
 const work=(async()=>{
  const parent=path.join(studioExportRoot(),lane,encodeURIComponent(projectId),"replicated");await mkdir(parent,{recursive:true});
  const receipt=path.join(parent,digest+".json");
  let restoreFile:string|undefined;
  try{
   const data=JSON.parse(await readFile(receipt,"utf8")),cached=path.resolve(data.file),relative=path.relative(parent,cached);
   if(!relative||relative.startsWith("..")||path.isAbsolute(relative))throw new Error("缓存文件路径不在本工程输出目录");
   try{if((await stat(cached)).size){registerStudioOutput(cached);registerStudioAsset(cached);return data;}restoreFile=cached;}
   catch(error){if((error as any).code!=="ENOENT")throw error;restoreFile=cached;}
  }catch(error){if((error as any).code!=="ENOENT")throw new Error("复刻保存记录无法读取，未覆盖原记录");}
  const directory=await mkdtemp(path.join(parent,"clip-")),temporary=path.join(directory,"download.tmp"),max=200*1024*1024;
  try{
   const response=await fetch(source,{signal:AbortSignal.timeout(180000),redirect:"follow"});
   if(!response.ok||!response.body)throw new Error("复刻视频下载失败：HTTP "+response.status);
   if(Number(response.headers.get("content-length"))>max)throw new Error("复刻视频超过200MB");
   let bytes=0;
   await pipeline(Readable.fromWeb(response.body as any),new Transform({transform(chunk,_encoding,callback){bytes+=chunk.length;callback(bytes>max?new Error("复刻视频超过200MB"):null,chunk);}}),createWriteStream(temporary,{flags:"wx"}));
   if(!bytes)throw new Error("复刻视频内容为空");
   const header=Buffer.alloc(16),handle=await open(temporary,"r");try{await handle.read(header,0,16,0);}finally{await handle.close();}
   const ext=header.toString("ascii",4,8)==="ftyp"?".mp4":header.subarray(0,4).equals(Buffer.from([26,69,223,163]))?".webm":undefined;
   if(!ext)throw new Error("下载结果不是MP4或WebM视频");
   let file=path.join(directory,"replicate"+ext);await rename(temporary,file);
   const metadata=JSON.parse((await execute(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_format","-show_streams","-of","json",file],{windowsHide:true,timeout:60000})).stdout);
   const video=metadata.streams.find((stream:any)=>stream.codec_type==="video"),duration=Number(metadata.format.duration);
   if(!video||!Number.isFinite(duration)||duration<=0)throw new Error("下载视频没有有效画面或时长");
   await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-i",file,"-frames:v","1","-f","null","-"],{windowsHide:true,timeout:60000});
   if(restoreFile){
    if(path.extname(restoreFile)!==ext)throw new Error("原视频链接的格式已变化，请使用新链接保存");
    await mkdir(path.dirname(restoreFile),{recursive:true});await rename(file,restoreFile);file=restoreFile;
   }
   const result={id:digest,file,fileName:path.basename(file),sourceUrl:source,duration:Math.round(duration*1000),width:video.width,height:video.height,aspectRatio:video.height>=video.width?"9:16":"16:9",bytes,aigcBadge:false,createdAt:new Date().toISOString()};
   const receiptTemp=receipt+"."+randomUUID()+".tmp";
   try{await writeFile(receiptTemp,JSON.stringify(result,null,2),{flag:"wx"});await rename(receiptTemp,receipt);}finally{await unlink(receiptTemp).catch(()=>{});}
   registerStudioOutput(file);registerStudioAsset(file);return result;
  }finally{await unlink(temporary).catch(()=>{});}
 })().finally(()=>inFlight.delete(key));inFlight.set(key,work);return work;
}

