import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"delivery-options-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const fixture=path.join(directory,"scenes.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=red:s=300x100:r=25:d=1","-f","lavfi","-i","color=lime:s=300x100:r=25:d=2","-f","lavfi","-i","color=blue:s=300x100:r=25:d=1","-filter_complex","[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]","-map","[v]","-c:v","libx264","-pix_fmt","yuv420p",fixture],{windowsHide:true});
const shop=http.createServer(async(_req,res)=>res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(fixture)));shop.listen(0,"127.0.0.1");await once(shop,"listening");
const server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function request(route:string,body?:any){const response=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});return {response,result:await response.json() as any};}
async function api(route:string,body?:any){const {response,result}=await request(route,body);assert(response.ok,JSON.stringify(result));return result;}
const probe=(file:string)=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8",windowsHide:true}));
const pixel=(file:string,x:number,y:number)=>[...execFileSync("ffmpeg",["-v","error","-i",file,"-vf",`format=rgb24,crop=1:1:${x}:${y}`,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","pipe:1"],{windowsHide:true})];
try{
 const project=await api("/api/project",{productName:"交付素材参数实测"}),route="/api/project/"+project.id;await api(route+"/replicate/save",{videoUrl:"http://127.0.0.1:"+(shop.address() as any).port});
 const upper=await api(route+"/cover",{title:"实际位置",position:"upper",frameAt:3.5}),lower=await api(route+"/cover",{title:"实际位置",position:"lower",frameAt:3.5});
 assert(pixel(upper.file,5,25)[2]<pixel(lower.file,5,25)[2]-50);assert(pixel(lower.file,5,180)[2]<pixel(upper.file,5,180)[2]-50);assert((await fetch(base+upper.url)).ok);
 const sheet=await api(route+"/contact-sheet",{frames:4,thumbWidth:120,mode:"smart",proxy:true});assert.equal(sheet.frames,4);assert(sheet.frameTimes.some((time:number)=>Math.abs(time-2)<.1),JSON.stringify(sheet.frameTimes));assert(sheet.proxyFile);const image=probe(sheet.file).streams[0];assert.equal(image.width,480);assert.equal(image.height,66);assert((await fetch(base+sheet.proxyUrl)).ok);const proxy=probe(sheet.proxyFile);assert(Math.abs(Number(proxy.format.duration)-4)<.1);
 const even=await api(route+"/contact-sheet",{frames:8,thumbWidth:180,mode:"even"});assert.equal(even.frames,8);assert.equal(probe(even.file).streams[0].width,720);assert.notDeepEqual(sheet.frameTimes,even.frameTimes);
 const gif=await api(route+"/preview-gif",{startSec:1.1,durationSec:1.3,width:240});const gifProbe=probe(gif.file);assert.equal(gifProbe.streams[0].width,240);assert(Math.abs(Number(gifProbe.format.duration)-1.3)<.2);const green=pixel(gif.file,30,20);assert(green[1]>180&&green[0]<50&&green[2]<50);assert((await fetch(base+gif.url)).ok);
 const invalid=await request(route+"/contact-sheet",{frames:20});assert(!invalid.response.ok);
 const ui=await promisify(execFile)("python",["scripts/verify-delivery-asset-options-ui.py"],{windowsHide:true,timeout:150000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 await fs.writeFile(path.join(root,"封面动图与分镜总览参数验收.json"),JSON.stringify({passed:true,directory,smartFrameTimes:sheet.frameTimes,gifDuration:gifProbe.format.duration,checks:["cover frameAt and upper/lower position measured in output pixels","scene detection controls smart samples","exact requested frame count and thumbnail width","timestamp labels and playable proxy","even samples differ from scene-priority selection","GIF start range duration width and actual green pixels","image and proxy registered download URLs","invalid frame count rejected","GUI controls cover contact sheet proxy GIF and downloads"]},null,2));console.log("PASS cover positions, scene-aware frames, timestamp proxy, GIF range and delivery UI");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();shop.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>shop.close(()=>resolve()));}
