import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {ExternalMediaTasks} from "../packages/agent-interface/src/external-media-tasks.js";
import {MediaProviderSettings} from "../packages/agent-interface/src/media-provider-settings.js";
import {MediaTaskPoller} from "../packages/agent-interface/src/media-task-poller.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"media-poller-"));process.env.STUDIO_STATE_ROOT=directory;
const png=await fs.readFile("packages/desktop-app/src/media/pocket.png"),digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
let submissions=0,polls=0,downloads=[0,0],failSecond=true,expired=false,fixture="";
const upstream=http.createServer(async(req,res)=>{
 if(req.url?.startsWith("/media/")){const index=Number(req.url.split("/").pop());downloads[index]++;if(expired||index===1&&failSecond){res.writeHead(expired?403:503).end("unavailable");return;}res.writeHead(200,{"Content-Type":"image/png"}).end(png);return;}
 res.setHeader("Content-Type","application/json");
 if(req.url==="/rep/models/owner/image"){res.end(JSON.stringify({latest_version:{openapi_schema:{components:{schemas:{Input:{type:"object",required:["prompt"],properties:{prompt:{type:"string"}}}}}}}}));return;}
 if(req.url==="/rep/models/owner/image/predictions"){submissions++;res.end(JSON.stringify({id:submissions===1?"one-paid-operation":"second-paid-operation",status:"starting"}));return;}
 if(req.url==="/rep/predictions/one-paid-operation"){polls++;res.end(JSON.stringify({id:"one-paid-operation",status:"succeeded",output:[fixture+"/media/0",fixture+"/media/1"]}));return;}
 res.writeHead(404).end("{}");
});upstream.listen(0,"127.0.0.1");await once(upstream,"listening");fixture="http://127.0.0.1:"+(upstream.address() as any).port;
const settings=new MediaProviderSettings(),connection=await settings.save({name:"自动恢复测试",provider:"replicate",baseUrl:fixture+"/rep",apiKey:"poller-key-fixture"});
let tasks=new ExternalMediaTasks(directory),worker=new MediaTaskPoller(()=>tasks,settings,0,0);
try{
 const raw=await settings.resolve({connectionId:connection.id,model:"owner/image",prompt:"owned PNG fixture",requestId:"one-operation"});
 const original=await tasks.submit(raw,"image",{lane:"commerce",purpose:"character-sheet"});assert.equal(original.connectionId,connection.id);assert.equal(submissions,1);
 await worker.runOnce();assert.equal(tasks.get(original.id).status,"unknown");assert.deepEqual(downloads,[1,1]);assert.equal(polls,1);
 worker.close();tasks.close();tasks=new ExternalMediaTasks(directory);failSecond=false;worker=new MediaTaskPoller(()=>tasks,settings,0,0);
 await Promise.all([worker.runOnce(),worker.runOnce(),worker.runOnce()]);
 const completed=tasks.get(original.id);assert.equal(completed.status,"completed");assert.equal(submissions,1);assert.equal(polls,1);assert.deepEqual(downloads,[1,2]);
 for(const url of completed.imageUrls){assert(url.startsWith("/api/files/"));assert.equal(digest(await fs.readFile(decodeURIComponent(url.slice("/api/files/".length)))),digest(png));}
 expired=true;worker.close();tasks.close();tasks=new ExternalMediaTasks(directory);
 const result=await tasks.poll({...raw,rowId:original.id});assert.equal(result.status,"completed");assert.deepEqual(downloads,[1,2]);assert.equal(submissions,1);
 // Credentials changed to a different origin must never be used to query the saved task.
 const second=await tasks.submit({...raw,requestId:"explicit-second-operation"},"image",{lane:"commerce"});
 await settings.save({id:connection.id,name:"changed",provider:"replicate",baseUrl:fixture+"/different",apiKey:"another-fixture-key"});
 const oldPolls=polls;worker=new MediaTaskPoller(()=>tasks,settings,0,0);await worker.runOnce();assert.equal(tasks.get(second.id).status,"pending");assert.equal(polls,oldPolls);assert.equal(submissions,2);
 await fs.writeFile(path.join(root,"后台原任务查询与下载恢复验收.json"),JSON.stringify({passed:true,directory,scope:"controlled local provider, actual PNG files, actual Windows encrypted credentials; zero paid external requests",submissions,polls,downloads,checks:["background reads original saved task only","immediate local download of completed temporary URLs","one failed download preserves success receipt and first cached image","restart resumes second result only","concurrent worker ticks deduplicate","PNG SHA256 preserved","expired upstream URL no longer needed after completion","changed connection origin never receives saved task query","new generation occurs only for distinct explicit operation"]},null,2));console.log("PASS background original-task polling, partial image downloads, expired URLs and credential origin guard");
}finally{worker.close();tasks.close();upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));}
