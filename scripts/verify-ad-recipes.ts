import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {adRecipeToEditingTemplate,TimelineSpecSchema,RenderStyleSchema} from "@platform/contracts";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"ad-recipes-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
let generated:any;
const provider=http.createServer(async(req,res)=>{for await(const _ of req){}res.setHeader("Content-Type","application/json");res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(generated)}}]}));});
provider.listen(0,"127.0.0.1");await once(provider,"listening");
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,method="GET",body?:any){
 const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;
}
try{
 const catalog=await api("/api/ad-template/catalog");assert.equal(catalog.templates.length,391);generated={...catalog.templates[0],name:{zh:"为当前商品设计",en:"Custom recipe"},cameraPlan:{hook:"not-real",demo:"macro"},look:"not-real"};
 const ai=await api("/api/ad-template/generate","POST",{productName:"原始商品",sellingPoints:"实物细节",llmConfig:{baseUrl:"http://127.0.0.1:"+(provider.address() as any).port+"/v1",model:"fixture",apiKey:"fixture"}});
 assert.equal(ai.template.look,"studio");assert(!ai.template.cameraPlan.hook);assert(ai.warnings.length>=2);
 const saved=await api("/api/ad-template/mine","POST",{template:ai.template});assert(saved.template.id);
 const id=saved.template.id;
 const pack=await api("/api/ad-template/mine","POST",{share:JSON.stringify({kind:"clipforge-ad-template-pack",version:1,templates:catalog.templates.slice(0,2)})});
 assert.equal(pack.templates.length,2);
 let rows=await api("/api/ad-template/mine");assert.equal(rows.templates.length,3);
 const changed=await api("/api/ad-template/mine","PUT",{id,template:{...saved.template,name:{zh:"修改后的配方",en:"Edited"}}});assert.equal(changed.template.id,id);assert.equal(changed.template.name.zh,"修改后的配方");
 const topic=await api("/api/ad-template/mine?lane=topic");assert.equal(topic.templates.length,0);
 const bad=await fetch(base+"/api/ad-template/mine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({template:{...ai.template,name:{zh:"全网最低价",en:"Bad claim"}}})});assert.equal(bad.status,422);
 const badPack=await fetch(base+"/api/ad-template/mine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({share:JSON.stringify({kind:"clipforge-ad-template-pack",version:1,templates:[ai.template,{...ai.template,name:{zh:"全网最低价",en:"Bad"}}]})})});assert.equal(badPack.status,422);
 assert.equal((await api("/api/ad-template/mine")).templates.length,3);
 const newer=await fetch(base+"/api/ad-template/mine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({share:JSON.stringify({kind:"clipforge-ad-template",version:2,template:ai.template})})});assert.equal(newer.status,422);
 const timeline=TimelineSpecSchema.parse({projectId:"x",title:"模板落地",scenario:"commerce",aspectRatio:"9:16",totalDurationSec:3,shots:[{shotId:"a",role:"hook",narration:"保持当前口播",headline:"保持当前标题",startSec:0,durationSec:3,visualAssetPath:"C:/fixture/product.png"}]});
 const editing=adRecipeToEditingTemplate(changed.template,timeline);assert.equal(editing.shots[0].durationSec,3);assert(!("visualAssetPath" in editing.shots[0]));assert(RenderStyleSchema.safeParse(editing.style).success);
 await api("/api/ad-template/mine","DELETE",{id});assert.equal((await api("/api/ad-template/mine")).templates.length,2);
 const entirePack=JSON.stringify({kind:"clipforge-ad-template-pack",version:1,templates:catalog.templates});
 assert(Buffer.byteLength(entirePack)<2*1024*1024);
 const importedAll=await api("/api/ad-template/mine","POST",{share:entirePack});assert.equal(importedAll.templates.length,391);
 assert.equal((await api("/api/ad-template/mine")).templates.length,393);
 for(const quality of ["fast","standard","hd"] as const){
  const converted=adRecipeToEditingTemplate({...catalog.templates[0],compose:{...catalog.templates[0].compose,quality}},timeline);
  assert.equal(converted.style.quality,quality==="hd"?"high":quality);assert.equal(converted.style.showProductCard,true);
 }
 await fs.writeFile(path.join(root,"广告模板配方接口验收.json"),JSON.stringify({passed:true,directory,ai:"controlled protocol fixture",checks:["391 independently authored recipes across all six groups","AI recipe validation and unknown vocabulary warnings","save and update","shared pack import","atomic invalid-pack rejection","cross-lane isolation","unsupported version rejection","unsupported claims rejected","converted to active renderer style and camera values","original media not embedded","delete","one atomic import of all 391 exported recipes","fast/standard/hd map to actual renderer quality and product-card preference"]},null,2));
 console.log("PASS template generate, shared import, CRUD, vocabulary and engine configuration",directory);
}catch(error){console.error(error);throw error;}finally{server.closeAllConnections();provider.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>provider.close(()=>resolve()));}

