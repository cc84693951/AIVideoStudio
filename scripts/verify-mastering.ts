import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createHash,randomUUID} from "node:crypto";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"mastering-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const fixture=path.join(directory,"flicker.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=gray:s=160x160:r=10:d=3,geq=lum='40+100*mod(N,2)':cb=128:cr=128","-f","lavfi","-i","sine=frequency=440:duration=3,volume=0.03","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",fixture],{windowsHide:true});
const shop=http.createServer(async(_req,res)=>res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(fixture)));shop.listen(0,"127.0.0.1");await once(shop,"listening");
let server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");let base="http://127.0.0.1:"+(server.address() as any).port;
async function request(route:string,body?:any){const response=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,result:await response.json() as any};}
async function api(route:string,body?:any){const {response,result}=await request(route,body);assert(response.ok,JSON.stringify(result));return result;}
const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
try{
 const project=await api("/api/project",{productName:"母版实际处理测试"}),route="/api/project/"+project.id,receipt=await api(route+"/replicate/save",{videoUrl:"http://127.0.0.1:"+(shop.address() as any).port});
 const source=(await api(route+"/compositions"))[0],original=digest(await fs.readFile(source.filePath)),before=await fs.readdir(path.dirname(source.filePath));
 const read=await api(route+"/mastering",{compositionId:receipt.compositionId});assert.equal(read.applied,false);assert.equal(read.analysis.hasAudio,true);assert(read.analysis.continuity.frameSamples>=29);assert(read.analysis.continuity.meanAdjacentLumaDelta>80);assert(Number(read.analysis.loudness.input_i)<-30);
 assert.deepEqual(await fs.readdir(path.dirname(source.filePath)),before,"Read-only analysis must not write QC or master folders");assert.equal((await api(route+"/compositions")).length,1);
 const invalid=await request(route+"/mastering",{compositionId:receipt.compositionId,apply:true});assert(!invalid.response.ok);
 const normal=await api(route+"/mastering",{compositionId:receipt.compositionId,apply:true,normalizeAudio:true,label:"双遍响度"});assert(normal.applied);assert(Math.abs(Number(normal.after.loudness.input_i)+14)<1);assert.equal(normal.aigcBadge,false);assert((await fetch(base+normal.reportUrl)).ok);
 const operationId=randomUUID(),input={compositionId:receipt.compositionId,apply:true,normalizeAudio:false,deflicker:true,wait:false,label:"去闪烁",operationId};
 const queued=await api(route+"/mastering",input),duplicate=await api(route+"/mastering",input);assert.equal(queued.id,duplicate.id);
 let done:any,deadline=Date.now()+30000;do{await new Promise(resolve=>setTimeout(resolve,200));done=(await api(route+"/compositions")).find((item:any)=>item.id===queued.id);if(done.status==="failed")throw new Error(done.error);}while(done.status!=="done"&&Date.now()<deadline);
 assert.equal(done.status,"done");assert(done.after.continuity.meanAdjacentLumaDelta<read.analysis.continuity.meanAdjacentLumaDelta*.4);assert.equal(done.aigcBadge,false);assert.notEqual(done.filePath,source.filePath);assert.equal(digest(await fs.readFile(source.filePath)),original);
 assert((await api(route)).snapshot.deliveries.some((delivery:any)=>delivery.mp4Path===done.filePath));
 server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");base="http://127.0.0.1:"+(server.address() as any).port;assert((await api(route+"/compositions")).some((item:any)=>item.id===queued.id&&item.status==="done"));
 const ui=await promisify(execFile)("python",["scripts/verify-mastering-ui.py"],{windowsHide:true,timeout:90000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 await fs.writeFile(path.join(root,"母版只读分析与实际处理验收.json"),JSON.stringify({passed:true,directory,sourceComposition:receipt.compositionId,normalizedComposition:normal.id,deflickerComposition:queued.id,sourceLUFS:read.analysis.loudness.input_i,normalizedLUFS:normal.after.loudness.input_i,lumaDeltaBefore:read.analysis.continuity.meanAdjacentLumaDelta,lumaDeltaAfter:done.after.continuity.meanAdjacentLumaDelta,checks:["default analysis leaves disk and compositions unchanged","actual scene and frame luminance decoding","two-pass loudness within 1 LU of -14 LUFS","actual deflicker reduces adjacent luminance changes","async operation idempotent and saved","new composition and works visible after restart","original SHA256 unchanged","unbadged source provenance preserved","GUI analysis and explicit master copy"]},null,2));console.log("PASS read-only mastering, two-pass loudness, real deflicker and immutable versions");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();shop.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>shop.close(()=>resolve()));}
