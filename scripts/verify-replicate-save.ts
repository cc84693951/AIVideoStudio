import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"replicate-save-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const file=path.join(directory,"fixture.mp4");
execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=teal:s=96x128:r=30:d=2","-f","lavfi","-i","sine=frequency=440:duration=2","-c:v","libx264","-c:a","aac","-pix_fmt","yuv420p","-shortest",file],{windowsHide:true});
const bytes=await fs.readFile(file);let downloads=0;
const upstream=http.createServer((_req,res)=>{
 if(_req.url==="/invalid"){res.end("not video");return;}
 if(_req.url==="/large"){res.writeHead(200,{"Content-Length":String(201*1024*1024)});res.end();return;}
 downloads++;res.writeHead(200,{"Content-Type":"video/mp4","Content-Length":bytes.length});res.end(bytes);
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");const media="http://127.0.0.1:"+(upstream.address() as any).port;
let server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");let base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,body?:any){const r=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});const value=await r.json() as any;assert(r.ok,JSON.stringify(value));return value;}
try{
 const p=await api("/api/project",{productName:"外部复刻成片保存"}),route="/api/project/"+p.id;
 const [a,b]=await Promise.all([api(route+"/replicate/save",{videoUrl:media+"/video"}),api(route+"/replicate/save",{videoUrl:media+"/video"})]);assert.equal(a.compositionId,b.compositionId);assert.equal(downloads,1);
 const compositions=await api(route+"/compositions");assert.equal(compositions.length,1);const composition=compositions[0];assert.equal(composition.aigcBadge,false);assert((await fs.readFile(composition.filePath)).equals(bytes));
 const played=await fetch(base+a.url,{headers:{Range:"bytes=0-15"}});assert.equal(played.status,206);assert.equal((await played.arrayBuffer()).byteLength,16);
 const project=await api(route);assert.equal(project.snapshot.deliveries[0].mp4Path,composition.filePath);assert.equal(project.snapshot.deliveries[0].zipArchivePath,"");
 assert((await api("/api/works")).some((item:any)=>item.mp4Path===composition.filePath));
 const gate=await fetch(base+route+"/gate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({compositionId:a.compositionId})});assert.equal(gate.status,409);assert(((await gate.json()) as any).issues.includes("外部复刻成片未嵌入AI生成标识"));
 const invalid=await fetch(base+route+"/replicate/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoUrl:media+"/invalid"})});assert(!invalid.ok);
 const large=await fetch(base+route+"/replicate/save",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoUrl:media+"/large"})});assert(!large.ok);
 assert(composition.filePath.startsWith(path.join(directory,"outputs")+path.sep));await fs.unlink(composition.filePath);
 const repaired=await api(route+"/replicate/save",{videoUrl:media+"/video"});assert.equal(repaired.compositionId,a.compositionId);assert.equal(downloads,2);assert((await fs.readFile(composition.filePath)).equals(bytes));
 server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");base="http://127.0.0.1:"+(server.address() as any).port;
 const restored=await api(route+"/replicate/save",{videoUrl:media+"/video"});assert.equal(restored.compositionId,a.compositionId);assert.equal(downloads,2);
 await fs.writeFile(path.join(root,"外部复刻成片保存验收.json"),JSON.stringify({passed:true,directory,projectId:p.id,downloads,checks:["actual MP4 bytes preserved","200MB bounded streaming","invalid content rejected","concurrent save deduplicated","persistent composition and works list","range playback","no editable draft invented","AIGC badge explicitly false and gate rejected","missing local output restored by same URL without new composition","restart reuses same composition"]},null,2));
 console.log("PASS external replicated video persistence, output playback, dedup and honest release gate");
}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));upstream.closeAllConnections();await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

