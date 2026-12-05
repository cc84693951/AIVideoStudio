import type {IncomingMessage} from "node:http";
import busboy from "busboy";
import path from "node:path";
import {createWriteStream} from "node:fs";
import {mkdir,mkdtemp,copyFile,stat,unlink} from "node:fs/promises";
import {pipeline} from "node:stream/promises";
import {studioStateRoot} from "./studio-paths.js";
import {analyzeLocalMedia} from "./media-edit.js";
import {registerStudioAsset} from "./output-registry.js";
export async function importBackgroundAudio(req:IncomingMessage,body:any,lane:string){
 const root=path.join(studioStateRoot(),"audio",lane);await mkdir(root,{recursive:true});
 const directory=await mkdtemp(path.join(root,"bgm-"));let file:string|undefined,name="";
 const max=20*1024*1024;
 const target=(original:string)=>{
  name=path.basename(original.replace(/\\/g,"/")).slice(0,240);
  const ext=path.extname(name).toLowerCase();
  if(![".mp3",".wav",".aac",".m4a"].includes(ext))throw new Error("背景音乐支持MP3、WAV、AAC和M4A");
  file=path.join(directory,"bgm"+ext);return file;
 };
 try{
  if(req.headers["content-type"]?.startsWith("multipart/form-data")){
   const parser=busboy({headers:req.headers,defParamCharset:"utf8",limits:{files:1,fileSize:max,fields:8,parts:10}});
   let work:Promise<void>|undefined,error:Error|undefined;
   parser.on("filesLimit",()=>{error=new Error("每次选择一个背景音乐文件");});
   parser.on("file",(field,stream,info)=>{
    try{
     if(field!=="file")throw new Error("背景音乐文件字段应为file");
     const destination=target(info.filename);
     stream.on("limit",()=>{error=new Error("背景音乐不能超过20MB");});
     work=pipeline(stream,createWriteStream(destination,{flags:"wx"}));work.catch(cause=>{error=cause;});
    }catch(cause){error=cause as Error;stream.resume();}
   });
   await pipeline(req,parser);await work;if(error)throw error;
  }else{
   if(typeof body.file!=="string"||!path.isAbsolute(body.file)||/^[/\\]{2}/.test(body.file))throw new Error("请选择本机背景音乐文件");
   if((await stat(body.file)).size>max)throw new Error("背景音乐不能超过20MB");
   await copyFile(body.file,target(body.name??path.basename(body.file)));
  }
  if(!file||(await stat(file)).size===0)throw new Error("没有收到背景音乐文件");
  const metadata=await analyzeLocalMedia({file});
  if(!metadata.streams.some((s:any)=>s.codec_type==="audio")||metadata.streams.some((s:any)=>s.codec_type==="video"&&!s.disposition?.attached_pic)||!Number.isFinite(metadata.duration)||metadata.duration<=0)throw new Error("文件没有有效的独立音轨");
  const format=String(metadata.format.format_name);
  const ext=path.extname(file),expected:Record<string,RegExp>={".wav":/wav/,".mp3":/mp3/,".aac":/aac/,".m4a":/mov|mp4|m4a/};
  if(!expected[ext].test(format))throw new Error("音频真实格式与文件扩展名不一致");
  registerStudioAsset(file);
  return {success:true,path:"/api/files/"+encodeURIComponent(file),file,name,duration:metadata.duration};
 }catch(error){if(file)await unlink(file).catch(()=>{});throw error;}
}

