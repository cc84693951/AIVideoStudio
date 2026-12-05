import assert from "node:assert/strict";
import fs from "node:fs/promises";
import {existsSync} from "node:fs";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {randomBytes,createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {ExternalMediaTasks} from "../packages/agent-interface/src/external-media-tasks.js";
import {captureProviderResponse} from "../packages/agent-interface/src/provider-response-cache.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"large-provider-response-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const image=path.join(directory,"large.png");
execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-f","rawvideo","-pix_fmt","rgb24","-video_size","2048x2048","-i","pipe:0","-frames:v","1",image],{input:randomBytes(2048*2048*3),windowsHide:true,maxBuffer:1024*1024});
const png=await fs.readFile(image),b64=png.toString("base64"),secret="fixture-large-image-key-123456";
assert(png.length>8*1024*1024);
const text=JSON.stringify({data:[{b64_json:b64},{b64_json:b64}],debug_api_key:secret});assert(text.length>20*1024*1024);
let submissions=0,signal:()=>void=()=>{},release:()=>void=()=>{};
const submitted=new Promise<void>(resolve=>signal=resolve),released=new Promise<void>(resolve=>release=resolve);
const upstream=http.createServer(async(_req,res)=>{
 submissions++;signal();await released;res.writeHead(200,{"Content-Type":"application/json","Content-Length":Buffer.byteLength(text)});
 const middle=text.indexOf(secret)+5;res.write(text.slice(0,middle));res.end(text.slice(middle));
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");
const raw={provider:"openai",baseUrl:"http://127.0.0.1:"+(upstream.address() as any).port+"/v1",apiKey:secret,model:"gpt-image-2.6-flare",prompt:"Own random-pixel protocol fixture",requestId:"large-receipt-one",options:{input:{n:2}}};
let service:ExternalMediaTasks|undefined=new ExternalMediaTasks(process.env.STUDIO_STATE_ROOT);
const promise=service.submit(raw,"image",{lane:"commerce"}).then(result=>({result}),error=>({error}));
try{
 await submitted;const row=service.list()[0];release();
 const receipt=path.join(process.env.STUDIO_STATE_ROOT!,"provider-responses",row.id+".submit.json");
 const deadline=Date.now()+30000;
 while(!existsSync(receipt)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
 assert(existsSync(receipt),"Successful response was not captured");
 const beforeClose=service.get(row.id);assert.equal(beforeClose.status,"submitting","Test must close before result commit");
 service.close();service=undefined;const closed=await promise;assert("error" in closed);
 const captured=await fs.readFile(receipt,"utf8");assert(!captured.includes(secret),"Raw receipt leaked bearer key");
 assert.equal(JSON.parse(captured).data[0].b64_json.length,b64.length);
 service=new ExternalMediaTasks(process.env.STUDIO_STATE_ROOT);
 assert.equal(service.get(row.id).status,"unknown");assert.equal(service.get(row.id).savedResponse,true);
 const recovered=await service.poll({...raw,rowId:row.id});assert.equal(recovered.status,"completed");assert.equal(recovered.imageUrls.length,2);assert.equal(submissions,1);
 const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex"),wanted=digest(png);
 for(const url of recovered.imageUrls){assert(url.startsWith("/api/files/"));assert.equal(digest(await fs.readFile(decodeURIComponent(url.slice("/api/files/".length)))) ,wanted);}
 assert(JSON.stringify(recovered).length<100000,"Large base64 must not stay in task database/UI payload");
 const lost=decodeURIComponent(recovered.imageUrls[0].slice("/api/files/".length));await fs.unlink(lost);
 const restored=await service.poll({...raw,rowId:row.id});assert.equal(restored.status,"completed");assert.equal(submissions,1);for(const url of restored.imageUrls)assert.equal(digest(await fs.readFile(decodeURIComponent(url.slice("/api/files/".length)))),wanted);
 const duplicate=await service.submit(raw,"image",{lane:"commerce"});assert.equal(duplicate.id,row.id);assert.equal(submissions,1);
 const shortFile=path.join(directory,"short-placeholder.json");
 await captureProviderResponse(new Response(JSON.stringify({data:[{b64_json:b64}],api_key:"x"})),shortFile,"x");
 const short=JSON.parse(await fs.readFile(shortFile,"utf8"));assert(short.data[0].b64_json===b64,"Short placeholder key corrupted encoded image");assert.equal(short.api_key,"[REDACTED]");
 await fs.writeFile(path.join(root,"大图回执与关闭恢复验收.json"),JSON.stringify({passed:true,directory,pngBytes:png.length,responseBytes:Buffer.byteLength(text),submissions,scope:"real >8MB PNG and >20MB successful provider JSON from local fixture; no paid service",checks:["successful receipt atomically saved before parsing/commit","streaming key redaction across chunk boundaries","closing during local result import leaves recoverable unknown row","restart recovers original synchronous response without task ID","zero repeated generation POST","large inline PNGs become registered local files","original PNG SHA256 preserved","compact task/UI payload","short placeholder key does not corrupt base64","duplicate operation reuses recovered result","deleted completed local image restored from original receipt without generation"]},null,2));
 console.log("PASS >20MB receipt, >8MB PNG, close/restart recovery and one generation request");
}finally{release();service?.close();upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

