import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"llm-api-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
let calls=0,fail=false,gate:Promise<void>|undefined,release:()=>void=()=>{},arrived:()=>void=()=>{};
const requests:any[]=[];
const upstream=http.createServer(async(req,res)=>{
 let raw="";for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):{};requests.push({path:req.url,model:body.model});
 res.setHeader("Content-Type","application/json");
 if(req.url==="/v1/models"){res.end(JSON.stringify({data:[{id:"qwen2.5:7b-instruct"},{id:"fixture-script"}]}));return;}
 if(req.url!=="/v1/chat/completions"){res.writeHead(404).end("{}");return;}
 if(body.messages?.[0]?.content==="Reply with OK."){res.end(JSON.stringify({choices:[{message:{content:"OK"}}]}));return;}
 calls++;arrived();if(gate)await gate;
 if(fail){res.writeHead(503).end(JSON.stringify({error:"fixture-key-do-not-log"}));return;}
 const publish=body.messages[0].content.includes("发布编辑");
 const content=publish?{titles:["真实商品细节","看看设计","按需选择"],hashtags:["#商品细节"],caption:"了解真实设计后再选择。",coverText:"真实细节",description:"展示已提供的商品信息。",interactionGuide:"你更关注哪些细节？",commentKit:{pinned:"想了解哪个细节？",objections:[{q:"适合我吗？",a:"请结合商品详情和自己的需要选择。"}]}}:
 {goldenHook:{headline:"看看真实细节",narration:"看看商品原始图片。"},shots:[{key:"detail",headline:"设计细节",narration:"只展示已提供的设计信息。",durationSec:3,stockQuery:"product design detail closeup"}],closingCta:{headline:"按需选择",narration:"查看详情再做选择。"}};
 res.end(JSON.stringify({model:body.model,choices:[{message:{content:"<think>fixture</think>\n"+JSON.stringify(content)}}]}));
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");
const llmConfig={baseUrl:"http://127.0.0.1:"+(upstream.address() as any).port+"/v1",apiKey:"fixture-key-do-not-log",model:"fixture-script"};
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,body?:any,method?:string){
 const response=await fetch(base+route,{method:method??(body?"POST":"GET"),headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
 const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;
}
try{
 const catalog=await api("/api/llm/models",llmConfig);assert(catalog.ok);assert(catalog.models.includes("qwen2.5:7b-instruct"));
 assert((await api("/api/llm/test",llmConfig)).ok);
 const p=await api("/api/project",{productName:"脚本接口验收",productDescription:"原始商品图片与设计细节。"}),url="/api/project/"+p.id;
 const result=await api("/api/llm/script",{projectId:p.id,productName:"脚本接口验收",productDescription:"原始商品图片与设计细节。",category:"digital",styleType:"unboxing",count:2,customRequirements:"自然口语",targetDuration:20,llmConfig});
 assert.equal(result.scripts.length,2);assert.equal(result.scripts[0].styleType,"unboxing");assert(result.scripts[0].shots.some((s:any)=>s.stockQuery==="product design detail closeup"));
 const saved=await api(url);assert.equal(saved.snapshot.direction.category,"数码 3C");assert.equal(saved.snapshot.direction.style,"开箱测评");assert.equal(saved.snapshot.targetDurationSec,20);
 const versions=await api(url+"/scripts");assert.equal(versions.filter((v:any)=>v.selected).length,1);assert(versions.some((v:any)=>v.id===result.scripts[1].id));
 await api(url+"/scripts",{selectedScriptId:result.scripts[1].id},"PATCH");
 assert((await api(url+"/scripts")).find((v:any)=>v.id===result.scripts[1].id).selected);
 const pack=await api("/api/llm/publish",{projectId:p.id,productName:"脚本接口验收",productDescription:"原始图片与设计细节。",platform:"小红书",llmConfig});
 assert.equal(pack.titles.length,3);assert(pack.commentKit.notice);assert.equal((await api(url)).snapshot.publish["小红书"].commentKit.pinned,pack.commentKit.pinned);
 const topic=await api("/api/topic/script",{topic:"展示给定的商品设计资料",facts:"只谈提供的设计资料",narrationStyle:"knowledge",count:2,llmConfig});
 assert(topic.projectId);assert.equal(topic.scripts.length,2);assert.equal((await api("/api/project/"+topic.projectId)).lane,"topic");
 const wrong=await fetch(base+"/api/topic/script",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId:p.id,topic:"另一个主题",llmConfig})});assert.equal(wrong.status,409);
 fail=true;const before=calls;
 const failed=await fetch(base+"/api/topic/script",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({topic:"失败后保留草稿",count:1,llmConfig})});
 assert.equal(failed.status,502);const failure=await failed.json() as any;assert(failure.projectId);assert(!JSON.stringify(failure).includes(llmConfig.apiKey));assert.equal(calls,before+1,"LLM failure cannot auto retry");assert((await api("/api/project/"+failure.projectId)).snapshot.topic);
 fail=false;
 gate=new Promise(resolve=>release=resolve);const received=new Promise<void>(resolve=>arrived=resolve);
 const concurrent=fetch(base+"/api/llm/script",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({projectId:p.id,count:1,llmConfig})});
 await received;
 await api(url,{productName:"生成期间用户的新修改"},"PATCH");release();
 const conflict=await concurrent;assert.equal(conflict.status,409);assert.equal((await api(url)).productName,"生成期间用户的新修改");
 const retained=await api(url+"/scripts");assert(retained.length>versions.length);
 const bytes=await fs.readFile(path.join(directory,"state","projects.sqlite"));assert(!bytes.includes(Buffer.from(llmConfig.apiKey)));
 await fs.writeFile(path.join(root,"LLM主题与发布接口验收.json"),JSON.stringify({passed:true,directory,upstream:"controlled OpenAI-compatible protocol fixture",calls,requests,checks:["tagged model IDs","actual inference probe","multiple persisted scripts","category and style mapping","English stock queries","selected-version activation","publish titles and comment kit persisted","topic project created","cross-lane overwrite blocked","failed draft retained","no transport retry","secrets redacted and not persisted","concurrent edits preserved and generated versions recoverable"]},null,2));
 console.log("PASS model/script/topic/publish API protocol and durable concurrency behavior",directory);
}catch(error){console.error(error);throw error;}finally{release();server.closeAllConnections();upstream.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

