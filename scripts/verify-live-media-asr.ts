import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {synthesizeFreeSpeech} from "../packages/agent-interface/src/free-speech.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"media-live-asr-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const spoken=await synthesizeFreeSpeech({text:"你好，今天我们一起看看这件商品的真实细节。请根据自己的需要选择。",voice:"zh-CN-XiaoxiaoNeural"});
const video=path.join(directory,"speech.mp4");
execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=0x234456:s=480x640:r=25","-i",spoken.file!,"-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",video],{windowsHide:true});
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,body?:any){const r=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});const value=await r.json() as any;assert(r.ok,JSON.stringify(value));return value;}
try{
 const p=await api("/api/project",{productName:"真实本机转写验收"}),url="/api/project/"+p.id;
 const {source}=await api(url+"/media",{file:video}),media=url+"/media/"+source.id;
 await api(media+"/transcript",{});
 let inspected;
 for(let i=0;i<240;i++){
  inspected=await api(media+"/edit?limit=2000");
  if(inspected.source.status!=="transcribing")break;
  await new Promise(r=>setTimeout(r,500));
 }
 assert.equal(inspected.source.status,"ready",JSON.stringify(inspected.source));assert(inspected.transcript.words.length>10);
 const text=inspected.transcript.words.map((w:any)=>w.text).join("");assert(text.includes("商品")&&text.includes("细节"),text);
 assert.equal(inspected.transcript.model,"sherpa-onnx/firered-ctc");
 await fs.writeFile(path.join(root,"真实本机转写接口验收.json"),JSON.stringify({passed:true,directory,sourceId:source.id,model:inspected.transcript.model,wordCount:inspected.transcript.words.length,recognizedText:text,silenceRanges:inspected.transcript.silenceRanges,sourceAudioSeconds:spoken.duration,paidGeneration:false},null,2));
 console.log("PASS actual free TTS -> imported video -> local ASR word document",directory);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}

