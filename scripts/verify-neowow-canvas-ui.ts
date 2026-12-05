import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"neowow-ui-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const video=path.join(directory,"fixture.mp4"),statsFile=path.join(directory,"stats.json");
execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=teal:s=96x128:r=30:d=0.4","-c:v","libx264","-pix_fmt","yuv420p",video],{windowsHide:true});
const stats={quotes:0,dispatches:0,polls:0,uploads:0},save=()=>fs.writeFile(statsFile,JSON.stringify(stats));
const transport=async(route:string,method?:string,body?:any)=>{
 if(route==="/v1/assets/upload"){stats.uploads++;await save();return {url:"https://media.example/ui-reference.png"};}
 if(route==="/v1/billing/quote"){
  stats.quotes++;await save();assert.equal(body.canvasSessionId,"fixture-canvas");assert.equal(body.durationSec,5);if(body.videoMode==="universal")assert.equal(body.referenceImageUrls.length,1);else{assert.equal(body.referenceImageUrls.length,0);assert.equal(body.referenceVideoUrls.length,1);assert.equal(body.referenceDurationSec,body.videoMode==="edit"?5:3);}
  return {quoteId:"ui-quote-"+stats.quotes,providerResolved:"neowow",pricingSource:"neowow_live_dry_run",modelId:body.modelId,modelDisplayName:"Seedance 2.0 UI fixture",kind:body.kind,aspectRatio:body.aspectRatio,resolution:body.resolution,durationSec:body.durationSec,referenceSummary:body.videoMode==="extend"?"视频延长模式 · 1段视频":body.videoMode==="edit"?"视频编辑模式 · 1段视频":"全能参考 · 1张图片",estimatedPoints:750,currentBalancePoints:5000,upstreamAccountPoints:100000,sufficientBalance:true,warnings:[],expiresAtIso:new Date(Date.now()+300000).toISOString()};
 }
 if(route==="/v1/jobs/dispatch"){stats.dispatches++;await save();assert.equal(body.confirmedPoints,750);return {jobId:"ui-neo-job",taskId:"ui-neo-task",quoteId:body.quoteId,modelId:"neo-video-2-0",status:"PENDING",resultUrls:[]};}
 if(route.endsWith("/poll")){stats.polls++;await save();return {jobId:"ui-neo-job",taskId:"ui-neo-task",modelId:"neo-video-2-0",status:"SUCCESS",resultUrls:["https://media.example/ui.mp4"]};}
 if(route.endsWith("/download"))return {file:video,kind:"video"};
 throw new Error("Unexpected transport "+route);
};
const catalog=async(kind:string)=>kind==="canvas"?[{sessionId:"fixture-canvas",name:"UI验证画布"}]:kind==="video"?[{value:"neo-video-2-0",name:"Seedance 2.0 UI fixture"}]:kind==="image"?[{model_name:"gpt-image-2.6-flare",model_display_name:"GPT Image 2.6 Flare"}]:[{soundId:"fixture-voice",soundName:"夹具音色"}];
const server=createSidecarHttpServer({neowowTransport:transport,neowowCatalog:catalog});server.listen(0,"127.0.0.1");await once(server,"listening");await save();
try{
 const result=await promisify(execFile)("python",["scripts/verify-neowow-canvas-ui.py"],{windowsHide:true,timeout:120000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:"http://127.0.0.1:"+(server.address() as any).port,STUDIO_FIXTURE_STATS:statsFile}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);assert.equal(stats.dispatches,1);assert.equal(stats.quotes,4);assert.equal(stats.polls,1);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).message);process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

