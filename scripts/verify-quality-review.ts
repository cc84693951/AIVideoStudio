import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"quality-review-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
let qualityCalls=0,judgeCalls=0,images=0,captured:any,judgePayload:any;
const dimensions=["visual-fidelity","temporal-coherence","shot-alignment","subject-fidelity","action-binding","continuity","text-integrity"];
const upstream=http.createServer(async(req,res)=>{
 let text="";for await(const chunk of req)text+=chunk;const body=JSON.parse(text);
 let value;
 if(Array.isArray(body.messages[1].content)){
  qualityCalls++;captured=body.messages[1].content;images+=captured.filter((item:any)=>item.type==="image_url").length;
  for(const item of captured.filter((item:any)=>item.type==="image_url"))assert(item.image_url.url.startsWith("data:image/jpeg;base64,"));
  value={version:1,summary:"依据采样图像需要人工复核。",overall:70,confidence:.7,verdict:"review",dimensions:dimensions.map(id=>({id,score:70,confidence:.8,summary:"夹具评估值",evidence:[{observation:"真实传入的图像协议已收到",severity:"warning"}]})),issues:[]};
 }else{
  judgeCalls++;judgePayload=JSON.parse(body.messages[1].content);
  value={verdicts:[{judge:"voice",issues:[{shotId:1,issue:"口播可更自然",tier:"invalid-tier"}]}],
   rewrites:[{shotId:1,voiceover:"看看商品原图。",tier:"default"},{shotId:2,voiceover:"这是 888GB 商品。",tier:"invariant"}],
   descriptionRewrites:[{shotId:1,description:"镜头从左侧移至商品细节。",tier:"taste"}],summary:"改写仅为建议。"};
 }
 res.setHeader("Content-Type","application/json");res.end(JSON.stringify({model:body.model,choices:[{message:{content:JSON.stringify(value)}}]}));
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+(server.address() as any).port,llmConfig={baseUrl:"http://127.0.0.1:"+(upstream.address() as any).port+"/v1",model:"fixture-review",apiKey:"fixture"};
async function api(route:string,method="GET",body?:any){
 const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
 const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;
}
try{
 const project=await api("/api/project","POST",{productName:"原始商品",productDescription:"商品真实细节"}),url="/api/project/"+project.id;
 await api(url+"/import-script","POST",{script:"看看原始商品图。展示真实细节。",title:"质量评审"});
 await api(url+"/scripts","PATCH",{shotTexts:[{shotId:1,description:"商品静置在桌面，镜头靠近外壳。"}]});
 const take=await api(url+"/assets","POST",{shotId:1,sourceUrl:path.resolve("packages/desktop-app/src/media/pocket.png"),type:"ai_generated",model:"fixture-image"});
 const before=(await api(url)).snapshot;
 const report=await api(url+"/quality","POST",{assetId:take.id,llmConfig});assert.equal(report.disposition.action,"manual-review");assert.equal(report.disposition.automatic,false);assert.equal(images,1);
 const stats=await api(url+"/quality");assert.equal(stats.candidates[0].latestReview.id,report.id);assert.equal(stats.modelStats[0].reviews,1);
 const accepted=await api(url+"/quality","PATCH",{reviewId:report.id,decision:"accepted"});assert.equal(accepted.disposition.action,"accept");
 await api(url+"/quality","POST",{assetId:take.id,llmConfig});assert.equal((await api(url+"/quality")).modelStats[0].reviews,1,"reassessments must not inflate per-model sample count");
 const judged=await api(url+"/script-judge","POST",{scriptId:"current",llmConfig});
 assert.equal(judged.verdicts[0].issues[0].tier,"taste");
 assert.equal(judged.rewrites.length,1);assert.equal(judged.rewrites[0].voiceover,"看看商品原图。");assert(judged.rejectedRewrites.length);
 assert(judgePayload.shots[0].description.includes("商品静置"));
 const after=(await api(url)).snapshot;assert.deepEqual(after.edits,before.edits,"reviews must not mutate script or active media");
 await api(url+"/scripts","PATCH",{shotTexts:[{shotId:1,description:judged.descriptionRewrites[0].description}]});
 assert.equal((await api(url+"/scripts"))[0].shots[0].description,"镜头从左侧移至商品细节。");
 const toRender=(await api(url)).snapshot;toRender.stems={voiceStemPath:path.join(root,"fixture-voice.wav")};toRender.style.bgmMood="none";toRender.volume=0;
 await api(url,"PATCH",{snapshot:toRender});await api(url+"/compose","POST",{});
 const firstGate=await fetch(base+url+"/gate",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});const blocked=await firstGate.json() as any;assert(blocked.issues.some((issue:string)=>issue.includes("AI素材")));
 const latest=(await api(url+"/quality")).candidates[0].latestReview;await api(url+"/quality","PATCH",{reviewId:latest.id,decision:"accepted"});
 const nextGate=await fetch(base+url+"/gate",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});const clear=await nextGate.json() as any;assert(!clear.issues.some((issue:string)=>issue.includes("AI素材")));
 const invalid=await fetch(base+url+"/quality",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({reviewId:report.id,decision:"auto-accept"})});assert.equal(invalid.status,400);
 await fs.writeFile(path.join(root,"素材与脚本评审接口验收.json"),JSON.stringify({passed:true,directory,model:"controlled review fixture, not a live quality verdict",qualityCalls,judgeCalls,images,checks:["actual image data sent","durable review and manual decision","no automatic regeneration","latest review per asset for model statistics","explicit script version","visual description separate from headline","unsupported number rewrite dropped","unknown adoption tier downgraded","reviews cannot mutate script","manual description edit persists","delivery gate honors latest manual quality decision"]},null,2));
 console.log("PASS visual quality, manual disposition and read-only five-judge script review protocol",directory);
}catch(error){console.error(error);throw error;}finally{server.closeAllConnections();upstream.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

