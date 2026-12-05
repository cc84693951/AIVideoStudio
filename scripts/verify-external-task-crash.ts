import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import {execFileSync,spawn} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {ExternalMediaTasks} from "../packages/agent-interface/src/external-media-tasks.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"external-task-crash-"));
process.env.STUDIO_STATE_ROOT=directory;const fixtureVideo=path.join(directory,"fixture.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=blue:s=96x128:r=30:d=0.3","-c:v","libx264","-pix_fmt","yuv420p",fixtureVideo],{windowsHide:true});
let fixtureBase="";
let submissions=0,signalSubmit:()=>void=()=>{};
const submitted=new Promise<void>(resolve=>signalSubmit=resolve);
const upstream=http.createServer(async(req,res)=>{
 if(req.url==="/media.mp4"){res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(fixtureVideo));return;}
 if(req.url==="/rep/models/owner/model"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify({latest_version:{openapi_schema:{components:{schemas:{Input:{type:"object",required:["prompt"],properties:{prompt:{type:"string"}}}}}}}}));return;}
 if(req.url==="/rep/models/owner/model/predictions"){submissions++;signalSubmit();return;}
 if(req.url==="/rep/predictions/original-task"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify({id:"original-task",status:"succeeded",output:[fixtureBase+"/media.mp4"]}));return;}
 res.writeHead(404).end();
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");
fixtureBase="http://127.0.0.1:"+(upstream.address() as any).port;
const raw={provider:"replicate",baseUrl:"http://127.0.0.1:"+(upstream.address() as any).port+"/rep",apiKey:"fixture-crash-key",model:"owner/model",prompt:"crash recovery",requestId:"crash-operation"};
const child=spawn(process.execPath,["--import","tsx","scripts/external-task-crash-fixture.ts"],{cwd:process.cwd(),env:{...process.env,STUDIO_CRASH_STATE:directory,STUDIO_CRASH_REQUEST:JSON.stringify(raw)},windowsHide:true,stdio:"pipe"});
let stderr="";child.stderr.on("data",chunk=>stderr+=chunk);
let service:ExternalMediaTasks|undefined;
try{
 await Promise.race([submitted,new Promise((_,reject)=>setTimeout(()=>reject(new Error("Fixture submit timeout: "+stderr)),15000))]);
 const exited=once(child,"exit");child.kill("SIGKILL");await exited;
 service=new ExternalMediaTasks(directory);
 const rows=service.list();assert.equal(rows.length,1);assert.equal(rows[0].status,"unknown");assert.equal(rows[0].taskId,null);assert.equal(submissions,1);
 const resumed=await service.submit(raw,"video");assert.equal(resumed.id,rows[0].id);assert.equal(resumed.status,"unknown");assert.equal(submissions,1);
 const attached=service.attach({...raw,rowId:rows[0].id,taskId:"original-task"},{});assert.equal(attached.taskId,"original-task");
 const completed=await service.poll({...raw,rowId:rows[0].id});assert.equal(completed.status,"completed");assert.equal(submissions,1);
 await fs.writeFile(path.join(root,"外部生成进程中断恢复验收.json"),JSON.stringify({passed:true,directory,childPid:child.pid,processExited:true,submissions,checks:["real child killed during outstanding generation POST","SQLite pre-submit operation survives","restart marks ambiguous result unknown","same operation never resubmits","explicit original task ID recovery","poll completed original task"]},null,2));
 console.log("PASS killed external-generation process recovery without automatic resubmission");
}finally{if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");service?.close();upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

