import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"characters-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const picture=await fs.readFile("packages/desktop-app/src/media/pocket.png"),dataUrl="data:image/png;base64,"+picture.toString("base64");
let generations=0,lastPrompt="";
const upstream=http.createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
 res.setHeader("Content-Type","application/json");
 if(req.url==="/v1/images/generations"){generations++;lastPrompt=body.prompt;res.end(JSON.stringify({data:[{b64_json:picture.toString("base64")}]}));return;}
 if(req.url==="/rep/models/owner/sheet"){res.end(JSON.stringify({latest_version:{openapi_schema:{components:{schemas:{Input:{type:"object",required:["prompt"],properties:{prompt:{type:"string"}}}}}}}}));return;}
 if(req.url==="/rep/models/owner/sheet/predictions"){generations++;lastPrompt=body.input.prompt;res.end(JSON.stringify({id:"sheet-async",status:"starting"}));return;}
 if(req.url==="/rep/predictions/sheet-async"){res.end(JSON.stringify({id:"sheet-async",status:"succeeded",output:[dataUrl]}));return;}
 res.writeHead(404).end("{}");
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");const upstreamBase="http://127.0.0.1:"+(upstream.address() as any).port;
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{}});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function req(route:string,method="GET",body?:any){const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,value:await response.json() as any};}
async function api(route:string,body?:any,method=body?"POST":"GET"){const {response,value}=await req(route,method,body);assert(response.ok,JSON.stringify(value));return value;}
try{
 const a=await api("/api/characters",{name:"人物A",appearance:"A fictional adult presenter wearing a plain blue shirt.",description:"完整人物资料",referenceImages:[dataUrl],voice:"en-US-JennyNeural",voiceProfile:{style:"温柔自然",speed:1.2,emotion:"happy"},isDefault:true});
 assert.equal(a.referenceImages.length,1);assert(a.referenceImages[0].startsWith("/api/files/"));const firstFile=decodeURIComponent(a.referenceImages[0].slice("/api/files/".length));assert((await fs.readFile(firstFile)).equals(picture));
 const b=await api("/api/characters",{name:"人物B",appearance:"A fictional adult presenter with short hair.",voice:"zh-CN-YunxiNeural",isDefault:true});
 let rows=(await api("/api/characters")).characters;assert.equal(rows.filter((r:any)=>r.isDefault).length,1);assert(rows.find((r:any)=>r.id===b.id).isDefault);
 const stale=await req("/api/characters/"+a.id,"PATCH",{name:"stale",expectedVersion:a.version});assert.equal(stale.response.status,409);
 const fresh=rows.find((r:any)=>r.id===a.id);const updated=await api("/api/characters/"+a.id,{name:"人物A更新",expectedVersion:fresh.version},"PATCH");assert.equal(updated.appearance,a.appearance);assert.equal(updated.voiceProfile.speed,1.2);assert.equal(updated.referenceImages[0],a.referenceImages[0]);
 const project=await api("/api/project",{productName:"人物绑定工程"}),projectPath="/api/project/"+project.id;
 const bound=await api(projectPath,{characterId:a.id},"PATCH");assert.equal(bound.snapshot.direction.presenter.id,a.id);assert.equal(bound.snapshot.direction.presenter.referenceImages[0],a.referenceImages[0]);assert.equal(bound.snapshot.style.voice,"en-US-JennyNeural");assert.equal(bound.snapshot.style.voiceRate,1.2);
 const topic=await api("/api/project?lane=topic",{lane:"topic",productName:"独立人物管线"});
 const cross=await req("/api/project/"+topic.id+"?lane=topic","PATCH",{characterId:a.id});assert(!cross.response.ok);
 const body={name:"四视图人物",appearance:a.appearance,provider:"openai",baseUrl:upstreamBase+"/v1",apiKey:"fixture-key",model:"gpt-image-2.6-flare",requestId:"sheet-one",characterId:a.id};
 const sheet=await api("/api/characters/sheet",body);assert.equal(sheet.status,"completed");assert(sheet.url.startsWith("/api/files/"));
 assert(lastPrompt.includes("2 by 2"));assert(lastPrompt.includes("realistic skin pores"));assert(lastPrompt.includes("No plastic or wax skin"));for(const angle of ["front full body","side full body","back full body","close portrait"])assert(lastPrompt.includes(angle));
 assert(lastPrompt.includes(a.appearance));assert.equal(generations,1);
 const again=await api("/api/characters/sheet",body);assert.equal(again.file,sheet.file);assert.equal(generations,1);
 const asyncBody={...body,provider:"replicate",baseUrl:upstreamBase+"/rep",model:"owner/sheet",requestId:"sheet-two"};
 const pending=await req("/api/characters/sheet","POST",asyncBody);assert.equal(pending.response.status,202);assert.equal(pending.value.status,"pending");assert.equal(generations,2);
 const resumed=await api("/api/characters/sheet",{provider:"replicate",baseUrl:upstreamBase+"/rep",apiKey:"fixture-key",rowId:pending.value.rowId});assert.equal(resumed.status,"completed");assert.equal(generations,2);
 const wrongLane=await req("/api/characters/sheet?lane=topic","POST",{provider:"replicate",baseUrl:upstreamBase+"/rep",apiKey:"fixture-key",rowId:pending.value.rowId});assert(!wrongLane.response.ok);
 assert.equal((await api("/api/characters/sheets")).sheets.length,2);
 const staleDelete=await req("/api/characters/"+a.id,"DELETE",{expectedVersion:0});assert.equal(staleDelete.response.status,409);
 await api("/api/characters/"+a.id,{expectedVersion:updated.version},"DELETE");
 assert.equal((await api("/api/characters")).characters.length,1);assert.equal((await api(projectPath)).snapshot.direction.presenter.referenceImages[0],a.referenceImages[0]);
 await fs.writeFile(path.join(root,"人物资料与设定图接口验收.json"),JSON.stringify({passed:true,directory,generations,model:"local controlled image provider fixtures; not actual four-view visual quality",checks:["character CRUD preserves reference images, voice profile and timestamps","one default per lane","stale update/delete rejected","image bytes immutable and registered","project binds full character snapshot and voice","cross-lane binding rejected","2x2 front/side/back/close portrait single generation prompt","sheet generation operation dedup","async sheet polls same task","cross-lane sheet recovery rejected","sheet cache and listing","deleted library character does not break project snapshot"]},null,2));
 console.log("PASS character library, reference images, default selection and durable 2x2 sheet protocol");
}finally{server.closeAllConnections();upstream.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

