import type {IncomingMessage} from "node:http";
import {mkdir,mkdtemp,unlink,stat} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import path from "node:path";
import {pipeline} from "node:stream/promises";
import {Transform} from "node:stream";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {studioStateRoot} from "./studio-paths.js";
import {registerStudioAsset} from "./output-registry.js";
const execute=promisify(execFile);
export async function importNeowowReference(req:IncomingMessage,lane:string,ext:string){
 ext=ext.toLowerCase().replace(/^\./,"");
 const mediaType=["png","jpg","jpeg","webp"].includes(ext)?"image":["mp4","webm","mov"].includes(ext)?"video":["wav","mp3","m4a","aac","ogg"].includes(ext)?"audio":undefined;
 if(!mediaType)throw new Error("参考素材仅支持常见图片、视频和音频文件");
 const limit=(mediaType==="image"?8:mediaType==="audio"?20:80)*1024*1024;
 const expected=Number(req.headers["content-length"]??0);
 if(expected>limit)throw Object.assign(new Error("参考素材超过大小限制"),{statusCode:413});
 const root=path.join(studioStateRoot(),"neowow-references",lane);await mkdir(root,{recursive:true});
 const directory=await mkdtemp(path.join(root,"reference-")),file=path.join(directory,"reference."+ext);
 let size=0;
 try{
  await pipeline(req,new Transform({transform(chunk,_encoding,callback){size+=chunk.length;callback(size>limit?new Error("参考素材超过大小限制"):null,chunk);}}),createWriteStream(file,{flags:"wx"}));
  if(!size||expected&&expected!==size)throw new Error("参考文件为空或上传不完整");
  const probe=JSON.parse((await execute(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{windowsHide:true,timeout:60000})).stdout);
  const visual=probe.streams.find((s:any)=>s.codec_type==="video"&&!s.disposition?.attached_pic),audio=probe.streams.find((s:any)=>s.codec_type==="audio");
  if(mediaType==="audio"&&(!audio||visual)||mediaType!=="audio"&&!visual)throw new Error("参考素材的真实类型与文件类型不一致");
  const imageCodec:Record<string,string>={png:"png",jpg:"mjpeg",jpeg:"mjpeg",webp:"webp"};
  if(mediaType==="image"&&visual.codec_name!==imageCodec[ext])throw new Error("图片真实格式与扩展名不一致");
  if(mediaType!=="image"&&(!Number.isFinite(Number(probe.format.duration))||Number(probe.format.duration)<=0||Number(probe.format.duration)>120))throw new Error("参考视频或音频需在两分钟以内");
  await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-i",file,...(mediaType==="audio"?["-t","0.1"]:["-frames:v","1"]),"-f","null","-"],{windowsHide:true,timeout:60000});
  if(!(await stat(file)).size)throw new Error("参考素材无法读取");
  registerStudioAsset(file);return {file,mediaType,size};
 }catch(error){await unlink(file).catch(()=>{});throw error;}
}

