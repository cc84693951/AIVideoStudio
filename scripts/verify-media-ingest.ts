import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {parseProductPage} from "../packages/agent-interface/src/ingest-product.js";
import {applyGeneratedScript} from "../packages/agent-interface/src/generated-script.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"media-ingest-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
const image=await fs.readFile("packages/desktop-app/src/media/pocket.png");
const fixture=http.createServer((req,res)=>{
 if(req.url==="/image.png")return res.writeHead(200,{"Content-Type":"image/png"}).end(image);
 const origin="http://127.0.0.1:"+(fixture.address() as any).port;
 res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end('<html><head><title>fallback</title><script type="application/ld+json">'+JSON.stringify({"@type":"Product",name:"测试相机",description:"真实页面参数与设计细节。",brand:{name:"示例品牌"},image:origin+"/image.png",offers:{price:"129",priceCurrency:"CNY"}})+'</script></head></html>');
});fixture.listen(0,"127.0.0.1");await once(fixture,"listening");const origin="http://127.0.0.1:"+(fixture.address() as any).port;
async function post(route:string,body:unknown){const r=await fetch(base+route,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const data=await r.json() as any;assert(r.ok,JSON.stringify(data));return data;}
try{
 const data=await post("/api/ingest/product",{url:origin});assert.equal(data.productName,"测试相机");assert.equal(data.priceText,"CNY 129");assert.deepEqual(data.verifiedNumbers,["129"]);
 const parsed=parseProductPage('<html><meta property="og:title" content="手冲咖啡 &amp; 杯子"><meta property="og:image" content="/photo.jpg"></html>',origin);assert.equal(parsed.productName,"手冲咖啡 & 杯子");assert.equal(parsed.productImages[0],origin+"/photo.jpg");
 const form=new FormData();form.set("projectId","new-upload");for(let i=0;i<5;i++)form.append("files",new Blob([image],{type:"image/png"}),"../../商品"+i+".png");
 const response=await fetch(base+"/api/upload?lane=commerce",{method:"POST",body:form}),uploaded=await response.json() as any;assert(response.ok,JSON.stringify(uploaded));assert.equal(uploaded.paths.length,5);
 const hash=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
 for(const file of uploaded.files){assert(file.file.startsWith(path.join(directory,"state","uploads","commerce")));assert.equal(hash(await fs.readFile(file.file)),hash(image));}
 const streamed=await fetch(base+uploaded.paths[0],{headers:{Range:"bytes=0-7"}});assert.equal(streamed.status,206);assert.equal(Buffer.from(await streamed.arrayBuffer()).toString("hex"),image.subarray(0,8).toString("hex"));
 const project=await post("/api/project",{productName:"五图商品",images:uploaded.files.map((f:any)=>({name:f.name,file:f.file})),targetDurationSec:30,style:"开箱测评"});assert.equal(project.snapshot.sku.images.length,5);assert.equal(project.snapshot.targetDurationSec,30);assert.equal(project.snapshot.direction.style,"开箱测评");
 const remote=await post("/api/project",{productName:data.productName,productImages:data.productImages,price:data.priceText});assert.equal(remote.snapshot.sku.images.length,1);
 const generated=applyGeneratedScript(project.snapshot,"commerce",{goldenHook:{headline:"开场",narration:"开场口播"},shots:[{key:"one",headline:"细节",badgeText:"原图",narration:"查看细节",durationSec:2},{key:"two",headline:"外观",badgeText:"原图",narration:"查看外观",durationSec:2}],closingCta:{headline:"详情",narration:"查看详情"}});assert.equal(generated.sku!.sellingPoints[1].assetPath,uploaded.files[1].file);
 const invalid=new FormData();invalid.set("projectId","invalid");invalid.append("files",new Blob(["text"],{type:"image/png"}),"bad.png");assert.equal((await fetch(base+"/api/upload",{method:"POST",body:invalid})).status,400);
 const tooMany=new FormData();tooMany.set("projectId","over");for(let i=0;i<6;i++)tooMany.append("files",new Blob([image],{type:"image/png"}),"a.png");assert.equal((await fetch(base+"/api/upload",{method:"POST",body:tooMany})).status,400);
 assert.deepEqual(await fs.readdir(path.join(directory,"state","upload-staging")),[]);
 await fs.writeFile(path.join(directory,"report.json"),JSON.stringify({passed:true,multipart:true,fiveImages:true,pixelsPreserved:true,rangeRead:true,jsonLdAndOg:true,remoteImageImport:true,perShotImages:true,rejectInvalid:true,stagingClean:true},null,2));console.log("PASS multipart upload, five original images, product import, persistent gallery and per-shot assignment",directory);
}finally{await new Promise<void>(r=>server.close(()=>r()));await new Promise<void>(r=>fixture.close(()=>r()));}

