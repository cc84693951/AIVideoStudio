import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {spawn,execFile} from "node:child_process";
import {promisify} from "node:util";
import {LocalTaskQueue} from "../packages/agent-interface/src/local-task-queue.js";
const run=promisify(execFile),root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"local-queue-"));
const child=spawn(process.execPath,["--import","tsx","scripts/local-queue-crash-fixture.ts",directory],{windowsHide:true,stdio:["ignore","pipe","pipe"]});
let line="";const id=await new Promise<string>((resolve,reject)=>{child.stdout.on("data",chunk=>{line+=chunk;if(line.includes("\n"))resolve(JSON.parse(line.trim().split("\n")[0]).id);});child.on("error",reject);child.on("exit",code=>reject(new Error("Fixture exited "+code)));});
child.kill();await once(child,"exit");
let attempts=0,ffmpegStarted=false,ffmpegExited=false;
const queue=new LocalTaskQueue(async(kind,input,signal)=>{
 if(kind==="fail-once"){if(++attempts===1)throw new Error("fixture failure");return {value:input.value};}
 if(kind==="cancel"){
  try{ffmpegStarted=true;await run("ffmpeg",["-v","error","-nostdin","-re","-f","lavfi","-i","testsrc2=s=160x120:r=10","-t","30","-f","null","-"],{windowsHide:true,signal});}finally{ffmpegExited=true;}
  return {};
 }
 return {ok:true};
},directory);
try{
 assert.equal(queue.get(id)?.status,"interrupted");
 await new Promise(r=>setTimeout(r,100));assert.equal(queue.get(id)?.status,"interrupted","interrupted jobs must not auto retry");
 const task=queue.enqueue("fail-once",{value:8},"same-operation");
 for(let i=0;i<50&&queue.get(task.id)?.status!=="failed";i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(queue.get(task.id)?.status,"failed");assert.equal(attempts,1);
 assert.equal(queue.enqueue("fail-once",{value:8},"same-operation").id,task.id);assert.equal(attempts,1);
 assert.throws(()=>queue.enqueue("fail-once",{value:9},"same-operation"),/内容已变化/);
 queue.action(task.id,"retry");
 for(let i=0;i<50&&queue.get(task.id)?.status!=="succeeded";i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(queue.get(task.id)?.status,"succeeded");assert.equal(attempts,2);
 const cancel=queue.enqueue("cancel",{},"cancel-operation");
 for(let i=0;i<50&&!ffmpegStarted;i++)await new Promise(r=>setTimeout(r,20));
 assert(ffmpegStarted);await new Promise(r=>setTimeout(r,300));queue.action(cancel.id,"cancel");
 for(let i=0;i<50&&!ffmpegExited;i++)await new Promise(r=>setTimeout(r,20));
 assert(ffmpegExited);assert.equal(queue.get(cancel.id)?.status,"canceled");
 await fs.writeFile(path.join(root,"本机文字任务队列恢复验收.json"),JSON.stringify({passed:true,directory,checks:["own child process terminated","running state recovered as interrupted","no automatic retry","same operation ID deduplicated","changed content rejected","explicit retry","active FFmpeg canceled"]},null,2));
 console.log("PASS durable local queue recovery, idempotence, manual retry and active child cancellation");
}finally{queue.close();}

