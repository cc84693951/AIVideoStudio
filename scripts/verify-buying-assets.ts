import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"buying-assets-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const fixture=path.join(directory,"source.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=gray:s=640x960:r=25:d=6","-f","lavfi","-i","sine=frequency=440:duration=6","-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",fixture],{windowsHide:true});
const shop=http.createServer(async(_req,res)=>res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(fixture)));shop.listen(0,"127.0.0.1");await once(shop,"listening");
const server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function request(route:string,body?:any){const response=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,result:await response.json() as any};}
async function api(route:string,body?:any){const {response,result}=await request(route,body);assert(response.ok,JSON.stringify(result));return result;}
const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex"),probe=(file:string)=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8",windowsHide:true}));
try{
 const shopUrl="https://store.example/item?affiliate=keep&utm_source=old&utm_campaign=chosen#spec",project=await api("/api/project",{productName:"购买素材实际验收",shopUrl}),route="/api/project/"+project.id;await api(route+"/replicate/save",{videoUrl:"http://127.0.0.1:"+(shop.address() as any).port});const original=(await api(route+"/compositions"))[0],originalHash=digest(await fs.readFile(original.filePath));
 const qr=await api(route+"/shop-qr",{platform:"tiktok",size:384});assert.equal(probe(qr.file).streams[0].width,384);const link=new URL(qr.shopLink);assert.equal(link.searchParams.get("utm_source"),"tiktok");assert.equal(link.searchParams.get("affiliate"),"keep");assert.equal(link.searchParams.get("utm_campaign"),"chosen");assert.equal(link.hash,"#spec");assert((await fetch(base+qr.url)).ok);
 const blocked=await request(route+"/end-card",{platform:"douyin",seconds:2});assert.equal(blocked.response.status,409);assert.equal((await api(route+"/compositions")).length,1);
 const ending=await api(route+"/end-card",{platform:"tiktok",seconds:2});assert.equal(ending.fromSec,4);assert.equal(ending.duration,6);assert.equal(ending.aigcBadge,false);assert.equal(ending.endingSourceId,original.id);assert.notEqual(ending.file,original.filePath);assert((await fetch(base+ending.url)).ok);
 const output=probe(ending.file);assert.equal(output.streams.find((stream:any)=>stream.codec_type==="video").width,640);assert(output.streams.some((stream:any)=>stream.codec_type==="audio"));assert(Math.abs(Number(output.format.duration)-6)<.1);
 const before=path.join(directory,"before.png"),after=path.join(directory,"after.png");for(const [time,file] of [[2,before],[5,after]])execFileSync("ffmpeg",["-v","error","-y","-ss",String(time),"-i",ending.file,"-frames:v","1",file as string],{windowsHide:true});
 const decoded=await promisify(execFile)("python",["scripts/verify-buying-frames.py"],{windowsHide:true,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_QR_IMAGE:qr.file,STUDIO_FRAME_BEFORE:before,STUDIO_FRAME_AFTER:after,STUDIO_SHOP_LINK:qr.shopLink}});process.stdout.write(decoded.stdout);
 const forced=await api(route+"/end-card",{platform:"douyin",force:true,seconds:.5,ctaText:"测试: [A] 10% \\ 字"});assert(forced.warning);assert.equal(forced.endingSourceId,original.id);assert.equal(digest(await fs.readFile(original.filePath)),originalHash);
 const invalid=await request(route+"/shop-qr",{url:"javascript:alert(1)"});assert(!invalid.response.ok);
 const ui=await promisify(execFile)("python",["scripts/verify-buying-assets-ui.py"],{windowsHide:true,encoding:"utf8",timeout:120000,env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 await fs.writeFile(path.join(root,"购买二维码与成片尾部贴片验收.json"),JSON.stringify({passed:true,directory,sourceCompositionId:original.id,endingCompositionId:ending.id,seconds:ending.seconds,fromSec:ending.fromSec,duration:ending.duration,checks:["actual QR decodes to complete tracked shop URL","requested PNG size honored","affiliate campaign and URL fragment preserved","explicit platform maps utm_source","default Douyin guard and explicit override","QR absent before final seconds and decodable within final seconds","duration dimensions and audio preserved","CTA special characters rendered literally","source SHA256 unchanged","unbadged provenance carried into new composition","regenerating ending starts from original version","GUI QR image and processed MP4 downloads"]},null,2));console.log("PASS QR destination, actual final-seconds overlay, source preservation and UI");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();shop.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>shop.close(()=>resolve()));}
