import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {exportLocalVideo} from "../packages/agent-interface/src/render-local.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"reference-cuts-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
function ff(args:string[]){return execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y",...args],{windowsHide:true});}
const source=path.join(directory,"source.mp4");
ff(["-f","lavfi","-i","color=c=white:s=160x240:r=30:d=2","-f","lavfi","-i","color=c=black:s=160x240:r=30:d=2","-f","lavfi","-i","color=c=yellow:s=160x240:r=30:d=2","-filter_complex","[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]","-map","[v]","-c:v","libx264","-pix_fmt","yuv420p",source]);
const voice=path.join(directory,"silent.wav");ff(["-f","lavfi","-i","anullsrc=r=48000:cl=mono","-t","6",voice]);
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function request(route:string,method="GET",body?:any){const r=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(180000)});return {response:r,value:await r.json() as any};}
async function api(route:string,body?:any,method=body?"POST":"GET"){const {response,value}=await request(route,method,body);assert(response.ok,JSON.stringify(value));return value;}
try{
 const image=await api("/api/upload",{dataUrl:"data:image/png;base64,"+(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64"),name:"product.png",lane:"commerce"});
 const uploaded=image;
 const files=uploaded.images??uploaded.files??uploaded.uploaded??[uploaded];
 const file=files[0]?.file??files[0]?.filePath;
 assert(file,JSON.stringify(uploaded));
 const project=await api("/api/project",{productName:"参考切点验收",sourceType:"clone",productImages:[file]}),route="/api/project/"+project.id;
 const analyzed=await api("/api/replicate/analyze",{source});
 assert.equal(analyzed.shots.length,3);assert.notEqual(analyzed.file,source);assert((await fs.readFile(analyzed.file)).equals(await fs.readFile(source)));
 const created=await api(route+"/reference-cuts",{reference:analyzed.reference,shots:[{start:0,end:999}]});assert.equal(created.shots.length,3);assert.equal(created.shots[2].durationSec,2);
 const repeat=await api(route+"/reference-cuts",{reference:analyzed.reference});assert.equal(repeat.scriptId,created.scriptId);
 const A=created.scriptId,shot=created.shots[0].shotId;
 await api(route+"/reference-cuts",{scriptId:A,action:"lock",shotId:shot,locked:true},"PATCH");
 const locked=await request(route+"/reference-cuts","PATCH",{scriptId:A,action:"edit",shotId:shot,description:"new description"});assert.equal(locked.response.status,409);
 const gen=await request("/api/ai/video","POST",{projectId:project.id,shotId:shot,provider:"replicate",model:"owner/model",apiKey:"fixture"});assert(!gen.response.ok);assert(gen.value.error.includes("锁定"));
 await api(route+"/reference-cuts",{scriptId:A,action:"lock",shotId:shot,locked:false},"PATCH");
 const take=await api(route+"/assets",{shotId:shot,sourceUrl:source,type:"user_upload"});
 await api(route+"/reference-cuts",{scriptId:A,action:"lock",shotId:created.shots[1].shotId,locked:true},"PATCH");
 const blockedSpan=await request(route+"/reference-cuts","PATCH",{scriptId:A,action:"span",shotId:shot,lastShotId:created.shots[2].shotId,assetId:take.id});assert.equal(blockedSpan.response.status,409);
 await api(route+"/reference-cuts",{scriptId:A,action:"lock",shotId:created.shots[1].shotId,locked:false},"PATCH");
 const spanned=await api(route+"/reference-cuts",{scriptId:A,action:"span",shotId:shot,lastShotId:created.shots[2].shotId,assetId:take.id},"PATCH");
 assert.deepEqual(spanned.shots.map((s:any)=>s.referenceCut.segment.offset),[0,2,4]);
 const B=(await api(route+"/reference-cuts",{scriptId:A,action:"duplicate"},"PATCH")).scriptId;assert.notEqual(B,A);
 await api(route+"/reference-cuts",{scriptId:B,action:"edit",shotId:shot,description:"B version only"},"PATCH");
 let versions=await api(route+"/scripts"),old=versions.find((v:any)=>v.id===A),current=versions.find((v:any)=>v.id===B);
 assert.notEqual(old.timeline.shots[0].description,"B version only");assert.equal(current.timeline.shots[0].description,"B version only");
 assert.equal((await api(route+"/assets")).length,3);assert.equal((await api(route+"/assets?allScripts=1")).length,9);
 const stale=await request(route+"/reference-cuts","PATCH",{scriptId:A,action:"lock",shotId:shot,locked:true});assert.equal(stale.response.status,409);
 const topic=await api("/api/project?lane=topic",{lane:"topic",productName:"隔离主题",sourceType:"clone"});const cross=await request("/api/project/"+topic.id+"/reference-cuts?lane=topic","POST",{reference:analyzed.reference});assert(!cross.response.ok);
 const delivered=await exportLocalVideo({timeline:{...current.timeline,bgmMood:"none",bgmVolume:0,motionGraphics:false,transitionMode:"cut"},outputRootDir:directory});
 function pixel(frame:number){return [...ff(["-i",delivered.mp4Path,"-vf","select=eq(n\\,"+frame+"),crop=2:2:(iw-2)/2:(ih-2)/2,scale=1:1","-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","pipe:1"])];}
 const colors=[15,75,135].map(pixel);assert(colors[0].every(v=>v>230),JSON.stringify(colors));assert(colors[1].every(v=>v<20),JSON.stringify(colors));assert(colors[2][0]>200&&colors[2][1]>200&&colors[2][2]<30,JSON.stringify(colors));
 assert((await fs.stat(delivered.zipArchivePath!)).size>0);
 await fs.writeFile(path.join(root,"参考切点编辑与源偏移验收.json"),JSON.stringify({passed:true,directory,projectId:project.id,versions:[A,B],colors,delivered,checks:["real scene detection from three-color video","immutable reference source copy","server-generated cuts ignore client replacement","create idempotent","lock blocks edits and generation","locked span rejected atomically","0/2/4 second source offsets","duplicated script and immutable asset references","B editing preserves A","stale selected version rejected","physical lane check","actual rendered white/black/yellow center pixels","MP4 and editable draft"]},null,2));
 console.log("PASS reference cuts, locks, duplicate versions and actual source-offset MP4 pixels");
}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

