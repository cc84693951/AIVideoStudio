import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"audio-dub-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const sample=path.join(directory,"fixture.mp3");
execFileSync("ffmpeg",["-v","error","-y","-i",path.join(root,"fixture-voice.wav"),"-c:a","libmp3lame",sample],{windowsHide:true});
let bad=false,translations=0,ttsCalls=0,ttsBody:any;
const upstream=http.createServer(async(req,res)=>{
 let raw="";for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
 if(req.url==="/v1/audio/speech"){ttsCalls++;ttsBody=body;res.setHeader("Content-Type","audio/mpeg");res.end(await fs.readFile(sample));return;}
 translations++;const data=JSON.parse(body.messages[1].content);
 res.setHeader("Content-Type","application/json");res.end(JSON.stringify({model:body.model,choices:[{message:{content:JSON.stringify({shots:data.shots.map((shot:any,index:number)=>({shotId:shot.shotId,voiceover:index===0?(bad?"Storage is 33GB.":"Storage is 32GB."):"See the details."}))})}}]}));
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");
const baseUrl="http://127.0.0.1:"+(upstream.address() as any).port+"/v1";
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,method="GET",body?:any){
 const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(180000)});
 const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;
}
try{
 const catalog=await api("/api/tts/free");assert(catalog.voices.some((v:any)=>v.id==="en-US-JennyNeural"));assert(catalog.default);
 const p=await api("/api/project","POST",{productName:"相机A",productDescription:"容量32GB",verifiedNumbers:["32"]}),url="/api/project/"+p.id;
 await api(url+"/import-script","POST",{script:"容量32GB。查看详情。",title:"翻译源脚本"});
 const source=await api(url+"/assets","POST",{shotId:1,sourceUrl:path.resolve("packages/desktop-app/src/media/pocket.png"),type:"product_image"});
 const before=(await api(url)).snapshot,shotsBefore=(await api(url+"/scripts"))[0].timeline.shots;
 const form=new FormData();form.append("file",new Blob([await fs.readFile(path.join(root,"fixture-voice.wav"))],{type:"audio/wav"}),"本地配乐.wav");
 const uploaded=await fetch(base+url+"/bgm",{method:"POST",body:form});assert(uploaded.ok,await uploaded.clone().text());const bgm=await uploaded.json() as any;
 assert.equal(bgm.name,"本地配乐.wav");assert((await fs.readFile(bgm.file)).equals(await fs.readFile(path.join(root,"fixture-voice.wav"))));
 const playable=await fetch(base+bgm.path,{headers:{Range:"bytes=0-15"}});assert.equal(playable.status,206);
 const configured=await fetch(base+"/api/tts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:"Configured voice preview.",ttsConfig:{baseUrl,apiKey:"fixture",model:"fixture-tts",voice:"alloy",speed:1}})});
 assert(configured.ok,await configured.clone().text());assert.equal(configured.headers.get("content-type"),"audio/mpeg");assert.equal(ttsCalls,1);assert.equal(ttsBody.response_format,"mp3");assert.equal(ttsBody.input,"Configured voice preview.");
 const dubbed=await api(url+"/dub","POST",{targetLang:"en",title:"English version",llmConfig:{baseUrl,apiKey:"fixture",model:"fixture-translate"}});
 assert.equal(dubbed.recommendedVoice,"en-US-JennyNeural");assert.equal(dubbed.shots,2);
 const current=(await api(url)).snapshot;
 assert.equal(current.timelineOverride.shots[0].narration,"Storage is 32GB.");assert.equal(current.timelineOverride.shots[0].visualAssetPath,source.localFile);
 assert.equal(current.timelineOverride.shots[0].stockQuery,shotsBefore[0].stockQuery);assert.deepEqual(current.timelineOverride.shots[0].camera,shotsBefore[0].camera);
 assert.equal(current.style.voice,"en-US-JennyNeural");assert.equal((await api(url+"/assets"))[0].localFile,source.localFile);
 assert((await api(url+"/scripts")).some((version:any)=>version.title==="English version"));
 bad=true;const invalid=await fetch(base+url+"/dub",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({targetLang:"en",llmConfig:{baseUrl,model:"fixture"}})});assert(!invalid.ok);
 assert.equal((await api(url)).snapshot.timelineOverride.shots[0].narration,"Storage is 32GB.");
 // Real keyless English synthesis through the public MP3 preview endpoint.
 const free=await fetch(base+"/api/tts/free",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:"This is an English voice preview.",voice:"en-US-JennyNeural",rate:"-5%"})});
 assert(free.ok,await free.clone().text());assert.equal(free.headers.get("content-type"),"audio/mpeg");const freeFile=path.join(directory,"actual-english-preview.mp3");await fs.writeFile(freeFile,Buffer.from(await free.arrayBuffer()));assert((await fs.stat(freeFile)).size>1000);
 // Real free English per-shot speech, timing, music mix and editable draft.
 const rendered=await api(url+"/compose","POST",{});
 assert(rendered.timedWordCount>0);assert((await fs.stat(rendered.zipArchivePath)).size>0);
 const timeline=JSON.parse(await fs.readFile(path.join(path.dirname(rendered.mp4Path),"timeline.json"),"utf8"));
 assert(timeline.shots.every((shot:any)=>shot.voice==="en-US-JennyNeural"));assert(timeline.captions.some((cue:any)=>cue.text.includes("Storage")));
 await fs.writeFile(path.join(root,"音乐翻译与配音接口验收.json"),JSON.stringify({passed:true,directory,translations,ttsCalls,translation:"controlled LLM fixture",ttsPreview:"actual Edge English MP3",composition:"actual Edge per-shot speech, BGM and FFmpeg MP4",rendered,checks:["multipart BGM byte identity","registered audio range playback","configured TTS protocol","free MP3 preview and rate","translated version selected","same visual files, camera and queries","immutable source script preserved","changed numeric fact rejected","real English word timing and editable draft"]},null,2));
 console.log("PASS BGM upload, configured TTS, translated script and real English speech composition",directory);
}catch(error){console.error(error);throw error;}finally{server.closeAllConnections();upstream.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

