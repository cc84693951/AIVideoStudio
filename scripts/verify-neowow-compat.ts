import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"neowow-compat-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const video=path.join(directory,"fixture.mp4");
execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=teal:s=96x128:r=30:d=0.4","-c:v","libx264","-pix_fmt","yuv420p",video],{windowsHide:true});

let lastQuote:any;let quotes=0,dispatches=0,polls=0,downloads=0,changed=false,loseDispatch=false,fallback=false,downloadFail=false;
const jobs:any[]=[];
const transport=async(route:string,method?:string,body?:any)=>{
 if(route==="/v1/billing/quote"){
  lastQuote=body;quotes++;return {quoteId:"quote-"+quotes,providerResolved:"neowow",pricingSource:fallback?"catalog_fallback":"neowow_live_dry_run",modelId:body.modelId,modelDisplayName:"Fixture Seedance",kind:body.kind,aspectRatio:body.aspectRatio,resolution:body.resolution,durationSec:body.durationSec,referenceSummary:"universal 1 image",estimatedPoints:changed?751:750,currentBalancePoints:5000,upstreamAccountPoints:100000,sufficientBalance:true,warnings:[],expiresAtIso:new Date(Date.now()+300000).toISOString()};
 }
 if(route==="/v1/assets/upload"){assert((await fs.stat(body.filePath)).size>1000);return {url:"https://media.example/upload.png"};}
 if(route==="/v1/jobs/dispatch"){
  dispatches++;assert.equal(body.confirmedPoints,750);assert.equal(body.userConfirmed,true);assert(body.idempotencyKey.startsWith("compat_"));
  const job={jobId:"job-"+dispatches,taskId:"neo-task-"+dispatches,quoteId:body.quoteId,modelId:"neo-video-2-0",accountId:body.accountId,status:"PENDING",resultUrls:[]};jobs.push(job);
  if(loseDispatch)throw new Error("fixture lost dispatch response");return job;
 }
 if(route.startsWith("/v1/account/")&&route.endsWith("/jobs"))return jobs;
 if(route.endsWith("/poll")){polls++;const job=jobs.find(item=>route.includes("/"+item.jobId+"/"));job.status="SUCCESS";job.resultUrls=["https://media.example/one.mp4","https://media.example/two.mp4"];return job;}
 if(route.endsWith("/download")){
  downloads++;if(body.index===1&&downloadFail){downloadFail=false;throw new Error("fixture download lost");}
  return {file:video,kind:"video"};
 }
 throw new Error("Unexpected fixture transport "+route);
};
const server=createSidecarHttpServer({neowowTransport:transport});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function request(body:any){const response=await fetch(base+"/api/neowow",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});return {response,value:await response.json() as any};}
async function api(body:any){const {response,value}=await request(body);assert(response.ok,JSON.stringify(value));return value;}
try{
 const p=await (await fetch(base+"/api/project",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({productName:"NeoWoW兼容验收"})})).json() as any;
 const input={action:"preview",kind:"video",model:"neo-video-2-0",projectId:p.id,shotId:1,sessionId:"fixture-session",prompt:"Independent fixture scene",duration:5,resolution:"720p",aspect:"9:16",images:["https://media.example/first.png"]};
 const upload=await fetch(base+"/api/neowow?upload=reference&ext=png&projectId="+p.id,{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:await fs.readFile("packages/desktop-app/src/media/pocket.png")});
 assert(upload.ok);assert.equal(((await upload.json()) as any).mediaType,"image");
 const wrongUpload=await fetch(base+"/api/neowow?upload=reference&ext=png",{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:Buffer.from("not an image")});assert(!wrongUpload.ok);
 const quote=await api(input);assert.equal(quote.points,750);assert.equal(quote.balance,100000);assert.equal(quote.model,"neo-video-2-0");assert.equal(quotes,1);assert.equal(dispatches,0);
 const unconfirmed=await request({action:"submit",token:quote.token,confirmed:false});assert(!unconfirmed.response.ok);assert.equal(dispatches,0);assert.equal(quotes,1);
 const [first,duplicate]=await Promise.all([api({action:"submit",token:quote.token,confirmed:true}),api({action:"submit",token:quote.token,confirmed:true})]);assert.equal(first.taskId,duplicate.taskId);assert.equal(dispatches,1);assert.equal(quotes,2);
 const again=await api({action:"submit",token:quote.token,confirmed:true});assert.equal(again.taskId,first.taskId);assert.equal(dispatches,1);
 downloadFail=true;const partial=await request({action:"status",token:quote.token});assert(!partial.response.ok);assert.equal(downloads,2);
 const statuses=await Promise.all([api({action:"status",token:quote.token}),api({action:"status",token:quote.token})]);assert.equal(statuses[0].status,"SUCCESS");assert.equal(statuses[0].files.length,2);assert.equal(statuses[0].files[0].index,0);assert.equal(downloads,3);
 assert((await fs.stat(statuses[0].files[0].file)).size>1000);
 const q2=await api(input);changed=true;const updated=await request({action:"submit",token:q2.token,confirmed:true});assert.equal(updated.response.status,409);assert.equal(dispatches,1);
 const blockedReplay=await api({action:"submit",token:q2.token,confirmed:true});assert.equal(blockedReplay.recoverable,false);assert.equal(dispatches,1);changed=false;
 const q3=await api(input);loseDispatch=true;const lost=await request({action:"submit",token:q3.token,confirmed:true});assert(!lost.response.ok);assert.equal(dispatches,2);
 const recovered=await api({action:"status",token:q3.token});assert.equal(recovered.taskId,"neo-task-2");assert.equal(recovered.status,"SUCCESS");assert.equal(dispatches,2);
 const resubmitted=await api({action:"submit",token:q3.token,confirmed:true});assert.equal(resubmitted.taskId,"neo-task-2");assert.equal(dispatches,2);
 const form=new FormData();form.append("file",new Blob([await fs.readFile("packages/desktop-app/src/media/pocket.png")],{type:"image/png"}),"own-reference.png");
 const characterUpload=await fetch(base+"/api/characters/upload?lane=commerce",{method:"POST",body:form});assert(characterUpload.ok,await characterUpload.clone().text());const reference=(await characterUpload.json() as any).url;
 const refQuote=await api({...input,images:[reference,reference]});assert.equal(refQuote.images,1);assert.deepEqual(lastQuote.referenceImageUrls,["https://media.example/upload.png"]);assert.equal(dispatches,2);
 const unknownLocal=await request({...input,images:["/api/files/"+encodeURIComponent(path.join(directory,"unregistered.png"))]});assert(!unknownLocal.response.ok);assert.equal(dispatches,2);
 fallback=true;const offline=await request(input);assert(!offline.response.ok);assert.equal(dispatches,2);
 const badProject=await request({...input,projectId:"missing"});assert(!badProject.response.ok);
 assert.equal((await fs.readFile(".env","utf8")).match(/NEOWOW_ALLOW_PAID_DISPATCH=(\d)/)?.[1],"0");
 await fs.writeFile(path.join(root,"NeoWoW兼容报价与任务收据验收.json"),JSON.stringify({passed:true,directory,transport:"controlled gateway protocol fixture; zero real NeoWoW submissions",quotes,dispatches,polls,downloads,checks:["original preview/submit/status shape","true live quote required","model specification points balance shown","unconfirmed blocked","concurrent submit once","fresh video dry-run before dispatch","price change forces new confirmation","original task recovered after lost refreshed-quote dispatch response","partial downloads resumed per index","concurrent status dedup","actual MP4 candidate and true final frame","reference raw upload and type validation","offline catalog estimate blocked","project ownership","real paid switch stays 0","registered character reference uploaded before quote and deduplicated","unregistered local reference rejected"]},null,2));
 console.log("PASS NeoWoW compatible quote confirmation, refreshed receipt recovery and partial downloads");
}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

