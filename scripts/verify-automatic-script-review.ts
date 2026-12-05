import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {invokeAgentCompatibility} from "../packages/agent-interface/src/agent-compat.js";
import {reviewScriptForAutomation} from "../packages/agent-interface/src/quality-review-api.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"automatic-script-review-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
let calls=0,incomplete=false,unavailable=false,pause:(()=>void)|undefined,release:(()=>void)|undefined;
const upstream=http.createServer(async(req,res)=>{
 let text="";for await(const chunk of req)text+=chunk;const request=JSON.parse(text);calls++;
 if(pause){pause();pause=undefined;await new Promise<void>(resolve=>release=resolve);}
 if(unavailable){res.writeHead(503).end("fixture failure, do not block production");return;}
 const {shots}=JSON.parse(request.messages[1].content),quote=(index:number)=>shots[index].voiceover.slice(0,4);
 const report={summary:"自动评审夹具，不代表真实创作评分",verdicts:[
  {judge:"pace",issues:[{shotId:1,quote:quote(0),issue:"原句可更直接",tier:"default"}]},
  {judge:"voice",issues:[{shotId:3,quote:"没有出现在原文的引文",issue:"不能据此自动改写",tier:"default"}]},
  {judge:"idea",issues:[{shotId:2,quote:quote(1),issue:"品味建议只能展示",tier:"taste"}]},
  {judge:"structure",issues:[{shotId:4,quote:quote(3),issue:"不得改数字",tier:"invariant"}]},
  {judge:"visual",issues:[{shotId:1,quote:shots[0].description.slice(0,4),issue:"画面描述具体化",tier:"default"},{shotId:2,quote:shots[1].description.slice(0,4),issue:"保留事实",tier:"default"}]}],
  rewrites:[{shotId:1,voiceover:"请"+shots[0].voiceover.slice(1),tier:"default"},{shotId:2,voiceover:"请"+shots[1].voiceover.slice(1),tier:"taste"},{shotId:3,voiceover:"请"+shots[2].voiceover.slice(1),tier:"default"},{shotId:4,voiceover:shots[3].voiceover+"888",tier:"invariant"}],
  descriptionRewrites:[{shotId:1,description:"镜头靠近商品外壳，展示可见细节。",tier:"default"},{shotId:2,description:shots[1].description+"999GB",tier:"default"}]};
 if(incomplete)report.verdicts.pop();res.setHeader("Content-Type","application/json");res.end(JSON.stringify({model:request.model,choices:[{message:{content:JSON.stringify(report)}}]}));
});upstream.listen(0,"127.0.0.1");await once(upstream,"listening");process.env.STUDIO_LLM_BASE_URL="http://127.0.0.1:"+(upstream.address() as any).port+"/v1";process.env.STUDIO_LLM_MODEL="fixture-judges";
let server=createSidecarHttpServer({mediaPollIntervalMs:0,shotBatchIntervalMs:0,gatewayStarter:async()=>{}});server.listen(0,"127.0.0.1");await once(server,"listening");let base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,method="GET",body?:any){const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});const data=await response.json() as any;assert(response.ok,JSON.stringify(data));return data;}
async function project(){return api("/api/examples/camera-detail/create","POST",{});}
async function close(){server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
try{
 const original=await project(),route="/api/project/"+original.id,before=(await api(route+"/scripts"))[0].shots;
 const result=await api(route+"/script-judge","POST",{scriptId:"current",autoApply:true});assert.equal(result.latest.status,"reviewed");assert.equal(result.latest.applied.length,2);assert.equal(calls,1);assert(result.latest.rejected.length>=2);
 const after=(await api(route+"/scripts"))[0].shots;assert.equal(after[0].voiceover,"请"+before[0].voiceover.slice(1));assert.equal(after[0].description,"镜头靠近商品外壳，展示可见细节。");for(const index of [1,2,3])assert.equal(after[index].voiceover,before[index].voiceover);
 assert.equal(after[1].description,before[1].description);assert((await api(route+"/scripts")).some((item:any)=>item.id==="before-judge-"+result.latest.sourceDigest));
 await api(route+"/script-judge","POST",{scriptId:"current",autoApply:true});assert.equal(calls,1,"Repeated automation must not run judges twice for the same script");
 await close();server=createSidecarHttpServer({mediaPollIntervalMs:0,shotBatchIntervalMs:0,gatewayStarter:async()=>{}});server.listen(0,"127.0.0.1");await once(server,"listening");base="http://127.0.0.1:"+(server.address() as any).port;
 await api(route+"/script-judge","POST",{scriptId:"current",autoApply:true});assert.equal(calls,1,"Review and original version must survive sidecar restart");assert.equal((await api(route+"/script-judge")).latest.applied.length,2);
 incomplete=true;const partial=await project(),partialBefore=(await api("/api/project/"+partial.id)).snapshot;const partialResult=await reviewScriptForAutomation(partialBefore,"commerce");assert.equal(partialResult.scriptReview?.status,"incomplete");assert.deepEqual(partialResult.edits,partialBefore.edits);incomplete=false;
 unavailable=true;const skipped=await reviewScriptForAutomation(partialBefore,"commerce");assert.equal(skipped.scriptReview?.status,"unavailable");assert.deepEqual(skipped.edits,partialBefore.edits);unavailable=false;
 const racing=await project(),raceRoute="/api/project/"+racing.id;let started!:()=>void;const startedPromise=new Promise<void>(resolve=>started=resolve);pause=started;
 const pending=fetch(base+raceRoute+"/script-judge",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scriptId:"current",autoApply:true})});await startedPromise;
 const concurrent=(await api(raceRoute)).snapshot;concurrent.direction.requirements="用户在评审时新增的要求";await api(raceRoute,"PATCH",{snapshot:concurrent});release!();const conflict=await pending;assert.equal(conflict.status,409);assert.equal((await api(raceRoute)).snapshot.direction.requirements,concurrent.direction.requirements);
 const trace:string[]=[];const tool=await invokeAgentCompatibility("clipforge_create_video",{topic:"拍摄前的准备",wait:false},async request=>{trace.push(request.path);if(request.path==="/api/topic/script")return {projectId:"fixture-created"};return {status:"queued"};});assert.equal(tool.status,"queued");assert.deepEqual(trace,["/api/topic/script","/api/project/fixture-created/script-judge","/api/project/fixture-created/stock-fill","/api/project/fixture-created/compose"]);
 const ui=await promisify(execFile)("python",["scripts/verify-automatic-script-review-ui.py"],{windowsHide:true,encoding:"utf8",timeout:120000,env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:original.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 await fs.writeFile(path.join(root,"自动五判官与安全采纳验收.json"),JSON.stringify({passed:true,directory,calls,checks:["all five distinct judges required","default narration and visual rewrite applied before production","taste rewrite retained without application","unquoted nonexistent source rejected","number-changing narration and visual rewrites rejected","full original script version saved","same-content review is idempotent across restart","incomplete and unavailable judges do not block production","concurrent user change wins with HTTP409","MCP create orders judges before stock and composition","persistent automatic report and original text visible in editor"],scope:"controlled LLM protocol fixture, not a live creative-quality verdict"},null,2));console.log("PASS automatic five judges, grounded safe rewrites, original version, restart, CAS and editor history");
}finally{await close();upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));}
