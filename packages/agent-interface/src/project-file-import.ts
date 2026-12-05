import {createWriteStream} from "node:fs";
import {mkdir,mkdtemp,copyFile,stat,unlink,readFile} from "node:fs/promises";
import path from "node:path";
import {pipeline} from "node:stream/promises";
import {Transform} from "node:stream";
import type {IncomingMessage} from "node:http";
import {randomUUID} from "node:crypto";
import {studioStateRoot} from "./studio-paths.js";
import {analyzeLocalMedia} from "./media-edit.js";
import {registerStudioAsset} from "./output-registry.js";
export async function importProjectFile(req:IncomingMessage,body:any,lane:string,projectId:string,kind:"media"|"materials"){
 const limit=kind==="media"?1024*1024*1024:80*1024*1024;
 let name=body?.name??body?.file??req.headers["x-file-name"]??"video.mp4";
 try{name=decodeURIComponent(String(name));}catch{}
 name=path.basename(String(name).replace(/\\/g,"/")).slice(0,240);
 const extension=path.extname(name).toLowerCase();
 if(!(kind==="media"?[".mp4",".webm",".mov",".mkv",".m4v"]:[".mp4",".webm",".mov",".m4v",".jpg",".jpeg",".png",".webp"]).includes(extension))throw Object.assign(new Error("不支持的素材格式"),{statusCode:415});
 const parent=path.join(studioStateRoot(),"imports",lane);await mkdir(parent,{recursive:true});
 const directory=await mkdtemp(path.join(parent,"source-")),file=path.join(directory,randomUUID()+extension);
 try{
  let bytes=0;
  if(body?.file){
   if(!path.isAbsolute(body.file)||/^[/\\]{2}/.test(body.file))throw new Error("请输入本机素材的完整路径");
   bytes=(await stat(body.file)).size;if(!bytes||bytes>limit)throw new Error("文件为空或超过导入大小限制");
   await copyFile(body.file,file);
  }else{
   const expected=Number(req.headers["content-length"]??0);if(expected>limit)throw Object.assign(new Error("文件超过导入大小限制"),{statusCode:413});
   await pipeline(req,new Transform({transform(chunk,_encoding,callback){bytes+=chunk.length;callback(bytes>limit?new Error("文件超过导入大小限制"):null,chunk);}}),createWriteStream(file,{flags:"wx"}));
   if(!bytes||(expected&&expected!==bytes))throw new Error("文件为空或未完整上传");
  }
  const metadata=await analyzeLocalMedia({file});
  const video=metadata.streams.find((s:any)=>s.codec_type==="video");if(!video)throw new Error("文件没有可读取的画面");
  const isImage=[".jpg",".jpeg",".png",".webp"].includes(extension);
  const expectedCodec:Record<string,string>={".jpg":"mjpeg",".jpeg":"mjpeg",".png":"png",".webp":"webp"};
  if(isImage&&video.codec_name!==expectedCodec[extension])throw new Error("真实图片格式与文件名不一致");
  if(kind==="media"&&(!Number.isFinite(metadata.duration)||metadata.duration>7200||metadata.duration<=0))throw new Error("导入视频需要在两小时以内");
  registerStudioAsset(file);
  const id=randomUUID();
  return {id,projectId,originalName:name,name,filePath:file,url:"/api/files/"+encodeURIComponent(file),mimeType:isImage?"image/"+(extension===".jpg"||extension===".jpeg"?"jpeg":extension.slice(1)):extension===".webm"?"video/webm":extension===".mkv"?"video/x-matroska":extension===".mov"?"video/quicktime":"video/mp4",sizeBytes:bytes,
   duration:isImage?0:Math.round(metadata.duration*1000),width:video.width,height:video.height,frameRate:(()=>{const [n,d]=String(video.r_frame_rate??"30/1").split("/").map(Number);return n/(d||1)||30;})(),
   hasAudio:metadata.streams.some((s:any)=>s.codec_type==="audio"),kind:isImage?"image":"video",status:"imported",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),tags:[] as string[]};
 }catch(error){await unlink(file).catch(()=>{});throw error;}
}

