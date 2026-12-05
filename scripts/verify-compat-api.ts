import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {applyBundledRuntime} from "../packages/agent-interface/src/bundled-runtime.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"compat-api-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
process.env.STUDIO_BUNDLED_RUNTIME=path.resolve('packages/desktop-app/src-tauri/resources/sidecar/runtime');applyBundledRuntime();
const voice=path.join(directory,'voice.wav');execFileSync(process.env.FFMPEG_BIN!,['-v','error','-y','-f','lavfi','-i','sine=frequency=440:duration=12',voice],{windowsHide:true});
const picture='data:image/png;base64,'+(await fs.readFile('packages/desktop-app/src/media/pocket.png')).toString('base64');
const server=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{},scriptReviewer:async snapshot=>snapshot});server.listen(0,"127.0.0.1");await once(server,"listening");
const port=(server.address() as {port:number}).port,base="http://127.0.0.1:"+port;
const evidence:{path:string;method:string;status:number}[]=[];
async function request(route:string,method="GET",body?:unknown){
 const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
 evidence.push({path:route,method,status:response.status});
 const type=response.headers.get("content-type")??"";
 const value=type.includes("json")?await response.json():await response.text();
 if(!response.ok)throw new Error(JSON.stringify(value));return value as any;
}
try{
 assert.equal((await request("/api/health")).status,"ok");
 const project=await request("/api/project","POST",{productName:"接口全流程验收",productDescription:"原始商品图片与设计细节。"});
 const id=project.id,projectPath="/api/project/"+id;
 let snapshot=project.snapshot;
 snapshot.stems={voiceStemPath:voice};snapshot.style.bgmMood="none";snapshot.volume=0;
 snapshot.foreground={name:'独立商品图',url:picture};snapshot.background={name:'独立背景图',url:picture};
 await request(projectPath,"PATCH",{snapshot,name:"接口全流程验收"});
 const imported=await request(projectPath+"/import-script","POST",{title:"接口手写脚本",script:"展示商品原始图片。查看设计细节。"});
 assert.equal(imported.script.shots.length,2);
 const edited=await request(projectPath+"/scripts","PATCH",{scriptId:"current",shotTexts:[{shotId:1,text:"经过修改的真实口播。"}]});
 assert.equal(edited.script.shots[0].narration,"经过修改的真实口播。");
 const versions=await request(projectPath+"/scripts");assert(versions.length>=2);
 const qr=await request(projectPath+"/shop-qr","POST",{url:"https://example.com/compat"});
 const image=await fetch(base+qr.url);assert(image.ok,await image.clone().text());assert.equal(image.headers.get("content-type"),"image/png");const bytes=Buffer.from(await image.arrayBuffer());assert.equal(bytes.subarray(1,4).toString(),"PNG");
 const grid=await request(projectPath+"/storyboard-grid","POST",{local:true});assert((await fs.stat(grid.file)).size>0);
 snapshot=(await request(projectPath)).snapshot;snapshot.stems={voiceStemPath:voice};snapshot.style.bgmMood="none";snapshot.volume=0;
 await request(projectPath,"PATCH",{snapshot});
 const composed=await request(projectPath+"/compose","POST",{});assert((await fs.stat(composed.mp4Path)).size>0);assert((await fs.stat(composed.zipArchivePath)).size>0);
 assert.equal((await request(projectPath+"/compositions")).length,1);
 const works=await request("/api/works");assert(works.some((item:any)=>item.mp4Path===composed.mp4Path));
 const vtt=await request(projectPath+"/subtitle?format=vtt");assert(vtt.startsWith("WEBVTT\n\n"));assert(vtt.includes("经过修改的真实口播。"));
 const range=await fetch(base+composed.videoUrl,{headers:{Range:"bytes=0-15"}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,16);
 const cover=await request(projectPath+"/cover","POST",{title:"接口封面",frameAt:0.5});assert((await fs.stat(cover.file)).size>0);
 const exported=await request(projectPath+"/export-platform","POST",{ratio:"1:1",framing:"fit"});assert((await fs.stat(exported.file)).size>0);
 const current=await request("/v1/storage/record?"+new URLSearchParams({lane:"commerce",key:"commerce/"+encodeURIComponent(id)}));assert(current.value.deliveries.some((item:any)=>item.mp4Path===composed.mp4Path));
 const pipeline=await request(projectPath+"/pipeline","POST",{regenerate:false,stock:false});assert(pipeline.runId);
 let run;for(let i=0;i<600;i++){run=(await request(projectPath+"/pipeline")).run;if(["done","failed"].includes(run?.status))break;await new Promise(r=>setTimeout(r,500));}
 assert.equal(run?.status,"done",JSON.stringify(run));
 const queue=await request("/api/batch");const jobs=queue.filter((item:any)=>item.batchId===run.result.batchId);assert(jobs.length>0);assert(jobs.every((item:any)=>item.status==="succeeded"));for(const item of jobs){assert((await fs.stat(item.result.mp4Path)).size>1000);assert((await fs.stat(item.result.zipArchivePath)).size>1000);}
 await request(projectPath,"DELETE");
 const missing=await fetch(base+projectPath);assert.equal(missing.status,400);
 const report={passed:true,directory,evidence,composition:composed.mp4Path,pipelineRun:pipeline.runId,checks:['project create/read/update/delete and persistent imported script versions','manual script import and selected-shot edits preserve exact narration','real portable MP4/audio/draft/subtitle/range/download and export outputs','pipeline reaches actual succeeded jobs and retains output files'],fixtures:'isolated locally generated WAV/PNG, portable FFmpeg and SQLite; no model or paid generation'};
 await fs.writeFile(path.join(directory,'report.json'),JSON.stringify(report,null,2));await fs.writeFile(path.join(root,'工程脚本导入版本编辑与兼容接口验收.json'),JSON.stringify(report,null,2));
 console.log("PASS project/script/production/output/pipeline API flow",directory);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}

