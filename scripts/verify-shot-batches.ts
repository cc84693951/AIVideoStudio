import {ShotGenerationBatches} from "../packages/agent-interface/src/shot-batches.js";
import {StudioRecordStore} from "../packages/agent-interface/src/project-store.js";
import {MediaProviderSettings} from "../packages/agent-interface/src/media-provider-settings.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {savedTimeline} from "../packages/agent-interface/src/project-timeline.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"shot-batches-"));process.env.STUDIO_LLM_BASE_URL="http://127.0.0.1:1/v1";process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const video=path.join(directory,"dynamic.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=lime:s=96x128:r=10:d=1","-c:v","libx264","-pix_fmt","yuv420p",video],{windowsHide:true});
let posts=0,dropNext=false,holdNext=false,release:(()=>void)|undefined;const bodies:any[]=[];
const provider=http.createServer(async(req,res)=>{
 if(req.url==="/result.mp4")return res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(video));
 if(req.method==="POST"&&req.url==="/api/v3/contents/generations/tasks"){
  posts++;const id="batch-task-"+posts,chunks:Buffer[]=[];for await(const chunk of req)chunks.push(chunk);bodies.push(JSON.parse(Buffer.concat(chunks).toString()));
  if(dropNext){dropNext=false;req.socket.destroy();return;}
  if(holdNext){holdNext=false;await new Promise<void>(resolve=>{release=resolve;});}
  return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({id,status:"succeeded",content:{video_url:providerUrl+"/result.mp4"}}));
 }
 if(req.url?.startsWith("/api/v3/contents/generations/tasks/"))return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({id:req.url.split("/").at(-1),status:"succeeded",content:{video_url:providerUrl+"/result.mp4"}}));
 res.writeHead(404).end();
});provider.listen(0,"127.0.0.1");await once(provider,"listening");const providerUrl="http://127.0.0.1:"+(provider.address() as any).port;
let server=createSidecarHttpServer({mediaPollIntervalMs:0,shotBatchIntervalMs:80}),base="";
async function listen(){server.listen(0,"127.0.0.1");await once(server,"listening");base="http://127.0.0.1:"+(server.address() as any).port;}
async function close(){server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
async function request(route:string,body?:any,method=body?"POST":"GET"){const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,data:await response.json() as any};}
async function api(route:string,body?:any,method?:string){const r=await request(route,body,method);assert(r.response.ok,JSON.stringify(r.data));return r.data;}
async function until<T>(read:()=>Promise<T>,test:(value:T)=>boolean,timeout=90000){let value:T;const end=Date.now()+timeout;do{value=await read();if(test(value))return value;await new Promise(resolve=>setTimeout(resolve,100));}while(Date.now()<end);throw new Error("fixture timed out "+JSON.stringify(value!));}
await listen();
try{
 const connection=await api("/api/ai/settings",{name:"逐镜协议夹具",provider:"volcengine",baseUrl:providerUrl,apiKey:"fixture-only"});
 const prepare=async(id:string)=>api("/api/project/"+id+"/dynamic-batches",{connectionId:connection.id,model:"doubao-fixture",mode:"pin",options:{input:{duration:5}}});
 const confirm=async(id:string,plan:any)=>api("/api/project/"+id+"/dynamic-batches/"+plan.id+"/confirm",{confirmed:true,count:plan.total,specDigest:plan.specDigest});
 const get=(id:string,plan:any)=>api("/api/project/"+id+"/dynamic-batches/"+plan.id);
 const first=await api("/api/examples/camera-detail/create",{}),plan=await prepare(first.id);assert.equal(plan.total,4);assert.equal(posts,0);assert(plan.steps[1].preview.input.content.some((item:any)=>item.role==="last_frame"));
 assert.equal((await request("/api/project/"+first.id+"/dynamic-batches/"+plan.id+"/confirm",{confirmed:true,count:5,specDigest:plan.specDigest})).response.status,400);assert.equal(posts,0);
 await confirm(first.id,plan);const done=await until(()=>get(first.id,plan),batch=>["done","attention"].includes(batch.status));assert.equal(done.status,"done",JSON.stringify(done));assert.equal(done.completed,4);assert.equal(posts,4);
 const snapshot=(await api("/api/project/"+first.id)).snapshot,timeline=savedTimeline(snapshot,"commerce");assert(timeline.shots.every(shot=>shot.visualAssetPath?.endsWith(".mp4")));const candidates=await api("/api/project/"+first.id+"/assets");assert.equal(candidates.filter((item:any)=>item.selected).length,4);assert(candidates.every((item:any)=>item.generationPlan.condition.keyframe.endsWith(".png")));for(let i=1;i<4;i++){assert.equal(bodies[i].content.filter((item:any)=>item.role==="first_frame").length,1);assert.equal(bodies[i].content.filter((item:any)=>item.role==="last_frame").length,1);}
 await confirm(first.id,plan);assert.equal(posts,4);assert.equal((await request("/api/project/"+first.id+"/dynamic-batches",{connectionId:connection.id,model:"doubao-fixture"})).response.status,400,"completed dynamic shots must not auto rerun");
 // Lost upstream response: stop immediately, persist operation, restart, attach original id, resume.
 const second=await api("/api/examples/camera-detail/create",{}),lost=await prepare(second.id);dropNext=true;await confirm(second.id,lost);const attention=await until(()=>get(second.id,lost),batch=>batch.status==="attention");assert.equal(posts,5);const taskRow=attention.steps[0].rowId;assert(taskRow);await close();server=createSidecarHttpServer({mediaPollIntervalMs:0,shotBatchIntervalMs:80});await listen();await new Promise(resolve=>setTimeout(resolve,300));assert.equal(posts,5);assert.equal((await get(second.id,lost)).status,"attention");
 await api("/api/ai/recover",{connectionId:connection.id,rowId:taskRow,taskId:"batch-task-5",projectId:second.id,shotId:"import-0",kind:"video",model:"doubao-fixture"});await api("/api/project/"+second.id+"/dynamic-batches/"+lost.id+"/resume",{});const resumed=await until(()=>get(second.id,lost),batch=>["done","attention"].includes(batch.status));assert.equal(resumed.status,"done",JSON.stringify(resumed));assert.equal(posts,8,"original ambiguous first job must never be resubmitted");
 // Editing during the first call preserves its result candidate and stops all remaining calls.
 const third=await api("/api/examples/camera-detail/create",{}),changed=await prepare(third.id);holdNext=true;await confirm(third.id,changed);await until(async()=>!!release,Boolean);await api("/api/project/"+third.id+"/scripts",{shotTexts:[{shotId:"import-1",text:"用户新的口播。"}]},"PATCH");release!();release=undefined;const stopped=await until(()=>get(third.id,changed),batch=>batch.status==="attention");assert.equal(posts,9);assert.equal((await api("/api/project/"+third.id+"/assets")).length,1,"completed result remains as candidate before canonical adoption");assert.equal((await request("/api/project/"+third.id+"/dynamic-batches/"+changed.id+"/resume",{})).response.status,400);await api("/api/project/"+third.id+"/dynamic-batches/"+changed.id+"/cancel",{});
 // Stopping during a submitted task never dispatches another shot.
 const fourth=await api("/api/examples/camera-detail/create",{}),cancel=await prepare(fourth.id),parallel=await prepare(fourth.id);holdNext=true;await confirm(fourth.id,cancel);await until(async()=>!!release,Boolean);const ownedSession=(await get(fourth.id,cancel)).ownerSession,secondStore=new StudioRecordStore(),otherManager=new ShotGenerationBatches(secondStore,()=>{throw new Error("second manager must never execute owned batch");},new MediaProviderSettings(),0);await otherManager.runOnce();assert.equal((await get(fourth.id,cancel)).ownerSession,ownedSession);otherManager.close();secondStore.close();assert.equal((await request("/api/project/"+fourth.id+"/dynamic-batches/"+parallel.id+"/confirm",{confirmed:true,count:parallel.total,specDigest:parallel.specDigest})).response.status,400);await api("/api/project/"+fourth.id+"/dynamic-batches/"+cancel.id+"/cancel",{});release!();release=undefined;await new Promise(resolve=>setTimeout(resolve,500));assert.equal(posts,10);assert.equal((await get(fourth.id,cancel)).status,"cancelled");
 const staleProject=await api("/api/examples/camera-detail/create",{}),stale=await prepare(staleProject.id);await api("/api/project/"+staleProject.id+"/scripts",{shotTexts:[{shotId:"import-0",text:"确认前已修改。"}]},"PATCH");assert.equal((await request("/api/project/"+staleProject.id+"/dynamic-batches/"+stale.id+"/confirm",{confirmed:true,count:stale.total,specDigest:stale.specDigest})).response.status,400);assert.equal(posts,10);
 const gui=await api("/api/examples/camera-detail/create",{});
 const ui=await promisify(execFile)("python",["scripts/verify-shot-batches-ui.py"],{windowsHide:true,timeout:240000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:gui.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);assert.equal(posts,14);
 await fs.writeFile(path.join(root,"持久化逐镜动态批次验收.json"),JSON.stringify({passed:true,directory,fixtureGenerationPosts:posts,checks:["preflight all actual model inputs without generation","count and digest confirmation mandatory","sequential true-tail pin chain and automatic adoption of four shots","completed video shots skipped by default","lost response pauses remainder and survives server restart","manual original task recovery resumes remaining three only","editing stops before later charges while preserving result candidate","stop during active call never creates another task","task candidate and canonical project progress atomic","GUI explicit batch confirmation progress and load keeps unsaved edit backup","local provider protocol fixture only; no real paid generation"]},null,2));console.log("PASS durable sequential batches, restart recovery, edit/cancel guards and actual UI");
}catch(error){if(release)release();process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}finally{await close();provider.closeAllConnections();await new Promise<void>(resolve=>provider.close(()=>resolve()));}
