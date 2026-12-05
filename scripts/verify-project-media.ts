import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {renderTranscriptEdit} from "../packages/agent-interface/src/transcript-render.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"media-workflow-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");let transcribes=0;
const video=path.join(directory,"源视频.mp4");
execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc2=s=320x240:r=25:d=3","-f","lavfi","-i","sine=frequency=440:duration=3","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",video],{windowsHide:true});
const server=createSidecarHttpServer({mediaExecutor:async(kind,input,signal)=>{
 if(kind!=="transcript")return renderTranscriptEdit(input,signal);
 transcribes++;
 return {text:"你好今天看看商品细节",duration:3,model:"fixture ASR protocol",device:"fixture",language:"zh",
  words:["你好","今天","看看","商品","细节"].map((word,i)=>({word,startSec:i*.5,endSec:i*.5+.4})),
  captions:[{text:"你好今天看看商品细节",startSec:0,endSec:2.4}],voiceFile:path.join(root,"fixture-voice.wav"),silenceRanges:[{start:2.4,end:3}]};
}});
server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,method="GET",body?:any){
 const r=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined}),value=await r.json() as any;
 assert(r.ok,JSON.stringify(value));return value;
}
try{
 const p=await api("/api/project","POST",{productName:"转写文字剪辑验收"}),url="/api/project/"+p.id;
 const imported=await fetch(base+url+"/media",{method:"POST",headers:{"Content-Type":"video/mp4","X-File-Name":encodeURIComponent("导入视频.mp4")},body:await fs.readFile(video)});
 assert.equal(imported.status,201);const source=(await imported.json() as any).source,media=url+"/media/"+source.id;
 assert.equal(source.originalName,"导入视频.mp4");assert.equal(source.frameRate,25);assert(source.hasAudio);
 assert((await fs.readFile(source.filePath)).equals(await fs.readFile(video)));
 const material=await api(url+"/materials","POST",{file:path.resolve("packages/desktop-app/src/media/pocket.png")});
 const changed=await api(url+"/materials","PATCH",{id:material.materials[0].id,newName:"商品细节",tags:["自有","商品"]});assert.equal(changed.material.name,"商品细节");assert.equal((await api(url+"/materials")).materials.length,1);
 const started=await api(media+"/transcript","POST",{});assert(started.taskId);
 await api(media+"/transcript","POST",{});assert.equal(transcribes,1);
 let inspect=await api(media+"/edit?limit=2");assert.equal(inspect.source.status,"ready");assert.equal(inspect.transcript.words.length,2);assert(inspect.transcript.hasMore);
 const words=(await api(media+"/edit?limit=2000")).transcript.words;
 assert.equal(new Set(words.map((w:any)=>w.id)).size,5);
 const plan={removedWordIds:[words[1].id],removeSilence:true,silencePaddingMs:100,burnSubtitles:true,captionReplacements:[{wordIds:[words[0].id],text:"您好"}]};
 const preview=await api(media+"/edit","POST",{action:"preview",baseRevision:0,plan});
 assert.equal(preview.proposal.conflict,false);assert(preview.proposal.summary.outputDuration<3);
 assert.equal((await api(media+"/edit")).latestRevision,0,"preview is read-only");
 const operationId=randomUUID(),body={action:"apply",operationId,baseRevision:0,plan};
 const applied=await api(media+"/edit","POST",body);assert.equal(applied.edit.revision,1);
 const repeated=await api(media+"/edit","POST",body);assert(repeated.idempotent);assert.equal(repeated.edit.id,applied.edit.id);
 const stale=await fetch(base+media+"/edit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,operationId:randomUUID()})});assert.equal(stale.status,409);
 let edit;
 for(let i=0;i<100;i++){
  edit=(await api(media+"/edit")).latestEdit;
  if(["done","failed","interrupted"].includes(edit.status))break;
  await new Promise(r=>setTimeout(r,100));
 }
 assert.equal(edit.status,"done",JSON.stringify(edit));assert((await fs.stat(edit.result.file)).size>0);
 const subtitle=await fs.readFile(edit.result.subtitleFile,"utf8");assert(subtitle.includes("您好"));assert(!subtitle.includes("今天"));
 assert.equal((await api(media+"/edit?limit=2000")).transcript.words[0].text,"你好","correction must not rewrite source transcript");
 const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-count_frames","-show_streams","-show_format","-of","json",edit.result.file],{encoding:"utf8"}));
 assert(probe.streams.some((s:any)=>s.codec_type==="audio"));
 assert(Math.abs(Number(probe.format.duration)-preview.proposal.summary.outputDuration)<.085);
 const actual=await fetch(base+edit.result.videoUrl,{headers:{Range:"bytes=0-31"}});assert.equal(actual.status,206);assert.equal((await actual.arrayBuffer()).byteLength,32);
 const exports=[];
 for(const format of ["otio","edl","csv"]){
  const exported=await api(media+"/timeline","POST",{format,plan,inline:true});assert.equal(exported.clips,preview.proposal.summary.clips);
  const file=path.join(directory,"timeline."+format);await fs.writeFile(file,exported.content);exports.push(file);
 }
 const clips=await api(media+"/clips?query=商品&targetSeconds=5");assert.equal(clips.candidates.length,1);
 const audio=await fetch(base+media+"/audio");assert.equal(audio.headers.get("content-type"),"audio/wav");
 const batchId=randomUUID(),batch={action:"apply",batchId,baseRevision:1,items:[{label:"前半段",plan:{sourceRange:{start:0,end:1.2},burnSubtitles:false}},{label:"后半段",plan:{sourceRange:{start:1.2,end:2.8},burnSubtitles:false}}]};
 const queued=await api(media+"/batch","POST",batch);assert.equal(queued.edits.length,2);
 assert((await api(media+"/batch","POST",batch)).idempotent);
 let sources;
 for(let i=0;i<100;i++){sources=(await api(url+"/media")).sources;if(sources[0].edits.filter((e:any)=>e.batchId===batchId).every((e:any)=>e.status==="done"))break;await new Promise(r=>setTimeout(r,100));}
 assert(sources[0].edits.filter((e:any)=>e.batchId===batchId).every((e:any)=>e.status==="done"));
 await fs.writeFile(path.join(root,"持久化转写与文字剪辑验收.json"),JSON.stringify({passed:true,directory,asr:"controlled protocol fixture; real FFmpeg processing",transcribes,sourceId:source.id,video:edit.result.file,exports,checks:["raw video byte identity","material tags","stable word IDs and pagination","read-only preview","idempotent apply","stale revision 409","subtitle-only correction","actual clip and audio render","ranged playback","OTIO EDL CSV","keyword clip suggestions","atomic batch records and idempotence"]},null,2));
 console.log("PASS imported-media workflow with fixture ASR and actual render",directory);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}

