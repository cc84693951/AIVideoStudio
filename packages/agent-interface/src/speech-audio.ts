import path from "node:path";
import {mkdir,mkdtemp,readFile,writeFile} from "node:fs/promises";
import {existsSync} from "node:fs";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {z} from "zod";
import {studioStateRoot} from "./studio-paths.js";
const execute=promisify(execFile);
export async function freePreviewAudio(body:any){
 const text=(typeof body.text==="string"&&body.text.trim()?body.text.trim():"你好，这是免费配音的试听效果。").slice(0,200);
 const voice=typeof body.voice==="string"&&/^[A-Za-z0-9-]{1,70}$/.test(body.voice)?body.voice:"zh-CN-XiaoxiaoNeural";
 const rate=typeof body.rate==="string"&&/^[+-]?\d{1,3}%$/.test(body.rate)?body.rate:undefined;
 const root=path.join(studioStateRoot(),"speech-previews");await mkdir(root,{recursive:true});const directory=await mkdtemp(path.join(root,"voice-")),file=path.join(directory,"preview.mp3");
 const localPython=path.resolve(".local-tts",process.platform==="win32"?"Scripts/python.exe":"bin/python");
 const python=process.env.STUDIO_TTS_PYTHON??(existsSync(localPython)?localPython:undefined);
 const args=["--voice="+voice,"--text="+text,...(rate?["--rate="+rate]:[]),"--write-media",file];
 await execute(python??process.env.EDGE_TTS_BIN??"edge-tts",python?["-X","utf8","-m","edge_tts",...args]:args,{windowsHide:true,timeout:90000});
 return {bytes:await readFile(file),file,contentType:"audio/mpeg"};
}
export async function configuredSpeechAudio(raw:any){
 const request=z.object({text:z.string().trim().min(1).max(10000),ttsConfig:z.object({baseUrl:z.string().url(),apiKey:z.string().max(8192).default(""),model:z.string().min(1).max(160),voice:z.string().min(1).max(160),speed:z.number().min(.25).max(4).default(1)})}).parse(raw);
 const {ttsConfig:config}=request,url=new URL(config.baseUrl);
 if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error("TTS地址需要HTTP或HTTPS，密钥应单独填写");
 url.search="";url.hash="";url.pathname=url.pathname.replace(/\/audio\/speech\/?$/,"").replace(/\/+$/,"");
 if(!url.pathname||url.pathname==="/")url.pathname="/v1";
 const response=await fetch(url.href.replace(/\/$/,"")+"/audio/speech",{method:"POST",headers:{"Content-Type":"application/json",...(config.apiKey?{Authorization:"Bearer "+config.apiKey}:{})},body:JSON.stringify({model:config.model,voice:config.voice,input:request.text,speed:config.speed,response_format:"mp3"}),signal:AbortSignal.timeout(90000)});
 if(!response.ok)throw new Error("TTS端点返回HTTP "+response.status);
 if(!response.body)throw new Error("TTS没有返回音频");
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>25*1024*1024){await reader.cancel();throw new Error("试听音频超过25MB");}chunks.push(part.value);}}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks);if(!bytes.length)throw new Error("TTS返回空音频");
 const root=path.join(studioStateRoot(),"speech-previews");await mkdir(root,{recursive:true});const directory=await mkdtemp(path.join(root,"provider-")),source=path.join(directory,"source.audio"),file=path.join(directory,"preview.mp3");
 await writeFile(source,bytes);
 await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",source,"-vn","-c:a","libmp3lame","-b:a","192k",file],{windowsHide:true,timeout:60000});
 return {bytes:await readFile(file),file,contentType:"audio/mpeg"};
}

