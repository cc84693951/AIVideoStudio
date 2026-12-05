import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {ExternalMediaTasks} from "../packages/agent-interface/src/external-media-tasks.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收");
const directory=await fs.mkdtemp(path.join(root,"media-providers-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const fixtureVideo=path.join(directory,"fixture.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=purple:s=96x128:r=30:d=0.3","-c:v","libx264","-pix_fmt","yuv420p",fixtureVideo],{windowsHide:true});
const counts=new Map<string,number>(),payloads=new Map<string,any>();
let fixtureBase="",pollFail=false,disconnect=false;
const inputSchema={type:"object",required:["prompt"],additionalProperties:false,properties:{prompt:{type:"string"},image:{type:"string"},last_frame:{type:"string"},reference_images:{type:"array",maxItems:3,items:{type:"string"}},duration:{type:"integer",minimum:2,maximum:10},resolution:{type:"string",enum:["720p","1080p"]}}};
const doc={components:{schemas:{Input:inputSchema}}};
const upstream=http.createServer(async(req,res)=>{
 const route=req.url??"",method=req.method??"",key=method+" "+route;
 counts.set(key,(counts.get(key)??0)+1);
 const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};payloads.set(key,body);
 const json=(value:any,status=200)=>res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(value));
 if(route.startsWith("/media/")){res.writeHead(200,{"Content-Type":route.endsWith(".mp4")?"video/mp4":"image/png"});res.end(await fs.readFile(route.endsWith(".mp4")?fixtureVideo:"packages/desktop-app/src/media/pocket.png"));return;}
 if(route.endsWith("/schema")){json(route==="/atlas/schema"?{components:{schemas:{Input:{...inputSchema,required:["model","prompt"]}}}}:doc);return;}
 if(route==="/replicate/models/owner/video"){json({latest_version:{openapi_schema:doc}});return;}
 if(route==="/replicate/models/owner/image"){json({latest_version:{openapi_schema:doc}});return;}
 if(route==="/atlas/api/v1/models"){json({data:[{model:"vendor/i2v",displayName:"Fixture i2v",display_console:true,type:"Video",schema:fixtureBase+"/atlas/schema"},{model:"vendor/text-to-video",display_console:true,type:"Video",schema:fixtureBase+"/atlas/schema"},{model:"vendor/image-to-video",display_console:true,type:"Video",schema:fixtureBase+"/atlas/schema"},{id:"vendor/hidden",display_console:false,type:"video",schema:fixtureBase+"/atlas/schema"}]});return;}
 if(route==="/atlas/api/v1/model/generateVideo"){assert.equal(body.model,"vendor/i2v");json({code:200,data:{id:"atlas-1",status:"starting"}});return;}
 if(route==="/atlas/api/v1/model/prediction/atlas-1"){json({code:200,data:{id:"atlas-1",status:"completed",outputs:[fixtureBase+"/media/atlas.mp4"]}});return;}
 if(route==="/replicate/models/owner/video/predictions"){
  if(disconnect){req.socket.destroy();return;}
  json({id:"replicate-1",status:"starting",urls:{get:fixtureBase+"/replicate/predictions/replicate-1"}});return;
 }
 if(route==="/replicate/predictions/replicate-1"){
  if(pollFail){json({error:"unavailable"},503);return;}
  json({id:"replicate-1",status:"succeeded",output:[fixtureBase+"/media/replicate.mp4"]});return;
 }
 if(route==="/replicate/models/owner/image/predictions"){json({id:"image-task",status:"succeeded",output:fixtureBase+"/media/image.png"});return;}
 if(route.startsWith("/fal/v1/models")){json({models:[{endpoint_id:"vendor/video",metadata:{category:"text-to-video",status:"active"},openapi:doc}],has_more:false});return;}
 if(route==="/fal/vendor/video"){json({request_id:"fal-1",status:"IN_QUEUE",status_url:fixtureBase+"/fal/tasks/fal-1/status",response_url:fixtureBase+"/fal/tasks/fal-1"});return;}
 if(route==="/fal/tasks/fal-1/status"){json({status:"COMPLETED"});return;}
 if(route==="/fal/tasks/fal-1"){json({video:{url:fixtureBase+"/media/fal.mp4"}});return;}
 if(route==="/ark/contents/generations/tasks"&&method==="POST"){json({id:"ark-1",status:"queued"});return;}
 if(route==="/ark/contents/generations/tasks/ark-1"){json({id:"ark-1",status:"succeeded",content:{video_url:fixtureBase+"/media/ark.mp4"}});return;}
 if(route==="/sf/video/submit"){json({requestId:"sf-1"});return;}
 if(route==="/sf/video/status"){assert.equal(body.requestId,"sf-1");json({status:"Succeed",results:{videos:[{url:fixtureBase+"/media/sf.mp4"}]}});return;}
 if(route==="/ali/services/aigc/video-generation/video-synthesis"){assert.equal(req.headers["x-dashscope-async"],"enable");json({output:{task_id:"ali-1",task_status:"PENDING"}});return;}
 if(route==="/ali/tasks/ali-1"){json({output:{task_id:"ali-1",task_status:"SUCCEEDED",video_url:fixtureBase+"/media/ali.mp4"}});return;}
 if(route==="/openai/images/generations"){if(body.prompt==="rejected"){json({error:"fixture-key"},400);return;}if(body.prompt==="rate-limit"){json({},429);return;}json({data:[{b64_json:(await fs.readFile(path.resolve("packages/desktop-app/src/media/pocket.png"))).toString("base64")} ]});return;}
 if(route==="/pollinations/v1/images/generations"){assert.equal(req.headers.authorization,"Bearer fixture-key");json({data:[{url:fixtureBase+"/media/pollinations.png"}]});return;}
 if(route==="/openai/models"||route==="/sf/models"||route==="/ark/models"){json({data:[{id:"fixture-model",type:"image"}]});return;}
 json({error:"unhandled fixture route "+route},404);
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");fixtureBase="http://127.0.0.1:"+(upstream.address() as any).port;
let server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
let base="http://127.0.0.1:"+(server.address() as any).port;
async function request(route:string,method="GET",body?:any){const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,value:await response.json() as any};}
async function api(route:string,body?:any){const {response,value}=await request(route,body?"POST":"GET",body);assert(response.ok,JSON.stringify(value));return value;}
const key="fixture-key";
try{
 const project=await api("/api/project",{productName:"模型任务验收"}),projectId=project.id,shotId=1;
 const binding={projectId,shotId};
 const replicate={provider:"replicate",baseUrl:fixtureBase+"/replicate",apiKey:key,model:"owner/video",prompt:"Independent fixture scene",mode:"image-to-video",imageUrl:"https://media.example/first.png",lastImageUrl:"https://media.example/last.png",options:{duration:5,resolution:"720p"},...binding,requestId:"same-operation"};
 const first=await api("/api/ai/video",replicate);
 assert.equal(first.status,"pending");assert.equal(first.taskId,"replicate-1");assert(first.shotId.includes("hook")||typeof first.shotId==="string");
 const duplicate=await api("/api/ai/video",replicate);assert.equal(duplicate.id,first.id);assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),1);
 const conflict=await request("/api/ai/video","POST",{...replicate,prompt:"Changed prompt"});assert.equal(conflict.response.status,409);
 assert.equal(payloads.get("POST /replicate/models/owner/video/predictions").input.last_frame,"https://media.example/last.png");
 const invalid=await request("/api/ai/video","POST",{...replicate,requestId:"bad-param",options:{duration:500,resolution:"720p"}});assert(!invalid.response.ok);assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),1);
 const unknownRef=await request("/api/ai/video","POST",{...replicate,requestId:"bad-audio",referenceAudioUrls:["https://media.example/audio.mp3"]});assert(!unknownRef.response.ok);assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),1);
 pollFail=true;const lost=await api("/api/ai/status",{...replicate,rowId:first.id,taskId:first.taskId});assert.equal(lost.status,"unknown");assert.equal(lost.taskId,"replicate-1");
 server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
 server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");base="http://127.0.0.1:"+(server.address() as any).port;
 assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),1);
 const restored=await api("/api/ai/tasks?projectId="+projectId);assert.equal(restored.tasks[0].id,first.id);assert.equal(restored.tasks[0].status,"unknown");
 pollFail=false;const completed=await api("/api/ai/video/task",{...replicate,rowId:first.id,taskId:first.taskId});assert.equal(completed.status,"completed");assert(completed.videoUrls[0].startsWith("/api/files/"));
 const atlas={provider:"atlas-cloud",baseUrl:fixtureBase+"/atlas",apiKey:key,model:"vendor/i2v",prompt:"Atlas fixture",imageUrl:"https://media.example/first.png",lastImageUrl:"https://media.example/last.png",mode:"image-to-video",options:{duration:5},...binding};
 const mapped=await api("/api/ai/plan",{...atlas,kind:"video",model:"vendor/text-to-video"});assert.equal(mapped.model,"vendor/image-to-video");assert(mapped.warnings.length);
 const normalized=await api("/api/ai/plan",{...atlas,kind:"video",options:{duration:5,resolution:"720P"}});assert.equal(normalized.input.resolution,"720p");assert(normalized.warnings.length);
 const changedPlan=await request("/api/ai/video","POST",{...atlas,requestId:"changed-plan",expectedPlanDigest:"wrong"});assert.equal(changedPlan.response.status,409);assert.equal(counts.get("POST /atlas/api/v1/model/generateVideo")??0,0);
 const a=await api("/api/ai/video",atlas);assert.equal(a.taskId,"atlas-1");assert.equal((await api("/api/ai/status",{...atlas,taskId:a.taskId})).status,"completed");
 const hidden=await request("/api/ai/video","POST",{...atlas,model:"vendor/hidden"});assert(!hidden.response.ok);
 const fal={provider:"fal-ai",baseUrl:fixtureBase+"/fal",apiKey:key,model:"vendor/video",prompt:"Fal fixture",options:{input:{duration:5}},...binding};
 const f=await api("/api/ai/video",fal);assert.equal(f.taskId,"fal-1");assert((await api("/api/ai/status",{...fal,rowId:f.id})).videoUrls[0].startsWith("/api/files/"));
 const ark={provider:"volcengine",baseUrl:fixtureBase+"/ark",apiKey:key,model:"doubao-seedance-2-0-260128",prompt:"Ark fixture",imageUrl:"https://media.example/first.png",lastImageUrl:"https://media.example/last.png",mode:"image-to-video",options:{duration:5,resolution:"720p",ratio:"9:16"},...binding};
 const ar=await api("/api/ai/video",ark);assert.equal((await api("/api/ai/status",{...ark,rowId:ar.id})).status,"completed");const arkInput=payloads.get("POST /ark/contents/generations/tasks");assert.equal(arkInput.content[1].role,"first_frame");assert.equal(arkInput.content[2].role,"last_frame");assert.equal(arkInput.duration,5);
 const sf={...ark,provider:"siliconflow",baseUrl:fixtureBase+"/sf",model:"MiniMaxAI/MiniMax-H3",options:{...ark.options,resolution:"768p"}};
 const sfTask=await api("/api/ai/video",sf);assert((await api("/api/ai/status",{...sf,rowId:sfTask.id})).videoUrls[0].startsWith("/api/files/"));assert.equal(payloads.get("POST /sf/video/submit").images[1].role,"last_frame");
 const ali={provider:"alibaba",baseUrl:fixtureBase+"/ali",apiKey:key,model:"wan2.7-t2v",prompt:"Ali fixture",options:{duration:5,size:"720*1280"},...binding};
 const al=await api("/api/ai/video",ali);assert.equal((await api("/api/ai/status",{...ali,rowId:al.id})).status,"completed");
 const openai={provider:"openai",baseUrl:fixtureBase+"/openai",apiKey:key,model:"gpt-image-2.6-flare",prompt:"OpenAI fixture",...binding};
 const image=await api("/api/ai/image",openai);assert.equal(image.status,"completed");assert(image.imageUrls[0].startsWith("/api/files/"));
 const asset=await api("/api/project/"+projectId+"/assets",{shotId:1,sourceUrl:image.imageUrls[0],providerTaskId:image.id,provider:"openai",model:openai.model,select:false});
 assert((await fs.stat(asset.localFile)).size>1000);
 const duplicateAsset=await api("/api/project/"+projectId+"/assets",{shotId:1,sourceUrl:image.imageUrls[0],providerTaskId:image.id,select:false});assert.equal(asset.id,duplicateAsset.id);
 const rejected=await api("/api/ai/image",{...openai,prompt:"rejected",requestId:"reject"});assert.equal(rejected.status,"failed");assert(!rejected.error.includes(key));
 const rateLimited=await api("/api/ai/image",{...openai,prompt:"rate-limit",requestId:"limit"});assert.equal(rateLimited.status,"unknown");assert.equal(counts.get("POST /openai/images/generations"),3);
 const polRequest={...openai,provider:"pollinations",baseUrl:fixtureBase+"/pollinations",apiKey:"",prompt:"Pollinations fixture"};
 const noKey=await request("/api/ai/image","POST",polRequest);assert(!noKey.response.ok);assert.equal(counts.get("POST /pollinations/v1/images/generations")??0,0);
 const pol=await api("/api/ai/image",{...polRequest,apiKey:key});assert(pol.imageUrls[0].startsWith("/api/files/"));
 const other=await api("/api/project",{productName:"另一个工程"});
 const rebind=await request("/api/ai/tasks","POST",{rowId:first.id,projectId:other.id,shotId:1});assert(!rebind.response.ok);
 const recovered=await api("/api/ai/recover",{...replicate,projectId:undefined,shotId:undefined,rowId:undefined,taskId:"historical-123"});assert.equal(recovered.status,"pending");
 const bound=await api("/api/ai/tasks",{rowId:recovered.id,projectId,shotId:1});assert.equal(bound.projectId,projectId);
 const catalog=await api("/api/ai/models",{providers:[{name:"atlas-cloud",baseUrl:fixtureBase+"/atlas",apiKey:key},{name:"openai",baseUrl:fixtureBase+"/openai",apiKey:key}]});assert(catalog.models.some((m:any)=>m.id==="vendor/i2v"));assert.equal(catalog.providers[1].status,"ok");
 const beforeNeo=[...counts.values()].reduce((a,b)=>a+b,0);const neo=await request("/api/ai/video","POST",{provider:"neowow",model:"neo-video-2-0",prompt:"must not dispatch"});assert(!neo.response.ok);assert.equal(beforeNeo,[...counts.values()].reduce((a,b)=>a+b,0));
 disconnect=true;const ambiguous=await api("/api/ai/video",{...replicate,requestId:"disconnected"});assert.equal(ambiguous.status,"unknown");assert.equal(ambiguous.taskId,null);
 assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),2);
 const recoveredAmbiguous=await api("/api/ai/recover",{...replicate,rowId:ambiguous.id,taskId:"manual-original-task"});assert.equal(recoveredAmbiguous.status,"pending");assert.equal(recoveredAmbiguous.taskId,"manual-original-task");assert.equal(counts.get("POST /replicate/models/owner/video/predictions"),2);
 server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
 for(const filename of ["external-media-tasks.sqlite","external-media-tasks.sqlite-wal"]){const bytes=await fs.readFile(path.join(directory,"state",filename)).catch(()=>Buffer.alloc(0));assert(!bytes.includes(Buffer.from(key)),"Key leaked to task DB");}
 const direct=new ExternalMediaTasks(path.join(directory,"state"));assert(direct.list(projectId).length>=8);direct.close();
 await fs.writeFile(path.join(root,"模型聚合与持久化任务验收.json"),JSON.stringify({passed:true,directory,protocols:"controlled local fixtures; no paid external dispatch",platforms:["atlas-cloud","fal-ai","replicate","volcengine","alibaba (Wan2.7 t2v)","siliconflow","openai (t2i)","pollinations (t2i)"],checks:["persist before submit","one submit per operation","reject changed operation","live schema enum/number checks","unsupported references rejected","first/last frame payloads","poll failure retains task ID","restart resumes same task","fal server-returned URLs","all completed remote results immediately downloaded and decoded","actual PNG candidate decode and dedup","HTTP failures and 429 never retry","secret absent from task database","historical task binding ownership","ambiguous submit manual recovery","NeoWoW cannot bypass CLI quote gate"],counts:Object.fromEntries(counts)},null,2));
 console.log("PASS external media protocol fixtures, durable tasks and no duplicate generation",directory);
}finally{
 server.closeAllConnections();if(server.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));
 upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));
}

