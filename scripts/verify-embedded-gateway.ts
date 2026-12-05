import assert from "node:assert/strict";
import http from "node:http";
import {once} from "node:events";
import path from "node:path";
import fs from "node:fs/promises";
import {startEmbeddedGateway} from "../packages/agent-interface/src/embedded-gateway.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"embedded-gateway-"));
process.env.STUDIO_STATE_ROOT=directory;process.env.STUDIO_GATEWAY_STATE_ROOT=path.join(directory,"gateway");
const reserve=http.createServer();reserve.listen(0,"127.0.0.1");await once(reserve,"listening");const port=(reserve.address() as any).port;await new Promise<void>(resolve=>reserve.close(()=>resolve()));
process.env.STUDIO_GATEWAY_PORT=String(port);
const fixture=http.createServer(async(req,res)=>{
 if(req.url==="/v1/models"){res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({data:[{id:"fixture-script"}]}));return;}
 assert.equal(req.headers.authorization,"Bearer fixture-key");
 res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({model:"fixture-script",choices:[{message:{content:JSON.stringify({goldenHook:{headline:"本机服务",narration:"检查本机服务。"},shots:[{key:"s",headline:"生成结果",narration:"生成结构化脚本。",badgeText:"",durationSec:2,stockQuery:"coffee cup"}],closingCta:{headline:"完成",narration:"查看制作结果。"}})}}]}));
});fixture.listen(0,"127.0.0.1");await once(fixture,"listening");
const base="http://127.0.0.1:"+port;let close:Awaited<ReturnType<typeof startEmbeddedGateway>>;
try{
 close=await startEmbeddedGateway();assert(close);
 const health=await(await fetch(base+"/health")).json() as any;assert(Array.isArray(health.registeredModels));assert.equal(health.activationRequired,false);
 const settings={localOpenAiBaseUrl:"http://127.0.0.1:"+(fixture.address() as any).port+"/v1",localFastScriptModel:"fixture-script",localDefaultScriptModel:"fixture-script",localOpenAiApiKey:"fixture-key"};
 const saved=await fetch(base+"/v1/settings/models",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(settings)});assert(saved.ok);
 const result=await fetch(base+"/v1/llm/script",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scenario:"topic",modelId:"fixture-script",productOrTopicName:"本机服务",coreFacts:["本机服务"],targetDurationSec:10})});
 const script=await result.json() as any;assert(result.ok,JSON.stringify(script));assert.equal(script.shots[0].stockQuery,"coffee cup");
 await close();close=await startEmbeddedGateway();assert(close);
 const after=await(await fetch(base+"/v1/settings/models")).json() as any;assert.equal(after.localFastScriptModel,"fixture-script");assert(!JSON.stringify(after).includes("fixture-key"));
 process.env.STUDIO_NATIVE_INSTANCE="fixture-owned-instance";assert.equal(await startEmbeddedGateway(),undefined,"The same native process can reuse its own gateway");delete process.env.STUDIO_NATIVE_INSTANCE;
 const unrelated=http.createServer((_req,res)=>res.setHeader("Content-Type","application/json").end(JSON.stringify({status:"ok",registeredModels:[],pid:process.pid,instanceId:"another-instance"})));unrelated.listen(0,"127.0.0.1");await once(unrelated,"listening");
 process.env.STUDIO_GATEWAY_PORT=String((unrelated.address() as any).port);process.env.STUDIO_NATIVE_INSTANCE="fixture-owned-instance";
 try{await assert.rejects(startEmbeddedGateway(),/端口已被其他服务占用/);assert((await fetch("http://127.0.0.1:"+process.env.STUDIO_GATEWAY_PORT+"/health")).ok);}finally{delete process.env.STUDIO_NATIVE_INSTANCE;process.env.STUDIO_GATEWAY_PORT=String(port);await new Promise<void>(resolve=>unrelated.close(()=>resolve()));}
 await fs.writeFile(path.join(directory,"report.json"),JSON.stringify({passed:true,localGatewayAutoStart:true,fixtureScriptGeneration:true,settingsPersist:true,secretsMasked:true,paidDispatchEnabled:false,fixture:true},null,2));console.log("PASS embedded local gateway boot, script generation fixture, masked settings and restart persistence",directory);
}finally{await close?.();await new Promise<void>(r=>fixture.close(()=>r()));}

