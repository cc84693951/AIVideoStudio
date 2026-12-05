import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {execFileSync} from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
const fixtureDirectory=await fs.mkdtemp(path.resolve("实片验收/功能对齐验收/ui-video-fixture-")),fixtureVideo=path.join(fixtureDirectory,"video.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=teal:s=96x128:r=30:d=0.3","-c:v","libx264","-pix_fmt","yuv420p",fixtureVideo],{windowsHide:true});
const counts={image:0,video:0,polls:0};
const server=http.createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
 res.setHeader("Content-Type","application/json");
 if(req.url==="/media.mp4"){res.writeHead(200,{"Content-Type":"video/mp4"}).end(await fs.readFile(fixtureVideo));return;}
 if(req.url==="/stats"){res.end(JSON.stringify(counts));return;}
 if(req.url==="/v1/models"){res.end(JSON.stringify({data:[{id:"gpt-image-2.6-flare",type:"image",name:"GPT Image 2.6 Flare fixture"}]}));return;}
 if(req.url==="/v1/images/generations"){counts.image++;res.end(JSON.stringify({data:[{b64_json:(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64")}]}));return;}
 if(req.url==="/rep/models/owner/video"){res.end(JSON.stringify({latest_version:{openapi_schema:{components:{schemas:{Input:{type:"object",required:["prompt"],properties:{prompt:{type:"string"},duration:{type:"integer",minimum:2,maximum:10}}}}}}}}));return;}
 if(req.url==="/rep/models/owner/video/predictions"){counts.video++;res.end(JSON.stringify({id:"ui-video-"+counts.video,status:"starting"}));return;}
 if(req.url?.startsWith("/rep/predictions/ui-video-")){counts.polls++;res.end(JSON.stringify({id:req.url.split("/").pop(),status:"succeeded",output:[fixtureBase+"/media.mp4"]}));return;}
 res.statusCode=404;res.end(JSON.stringify({error:"fixture route"}));
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const fixtureBase="http://127.0.0.1:"+(server.address() as any).port;
process.env.STUDIO_STATE_ROOT=path.join(fixtureDirectory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(fixtureDirectory,"outputs");
const sidecar=createSidecarHttpServer({mediaPollIntervalMs:0});sidecar.listen(0,"127.0.0.1");await once(sidecar,"listening");const sidecarBase="http://127.0.0.1:"+(sidecar.address() as any).port;
const before=await (await fetch(sidecarBase+"/api/ai/settings")).json() as any;
try{
 const result=await promisify(execFile)("python",["scripts/verify-media-generation-ui.py"],{windowsHide:true,timeout:120000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:fixtureBase,STUDIO_SIDECAR_FIXTURE_BASE:sidecarBase}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);
 if(counts.image!==1||counts.video!==1||counts.polls!==1)throw new Error("Duplicate generation or incorrect recovery "+JSON.stringify(counts));
}catch(error){process.stderr.write((error as any).stderr??(error as Error).message);process.exitCode=1;}
finally{
 const after=await (await fetch(sidecarBase+"/api/ai/settings")).json() as any;
 for(const c of after.connections)if(!before.connections.some((old:any)=>old.id===c.id)&&c.baseUrl.startsWith(fixtureBase))await fetch(sidecarBase+"/api/ai/settings",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:c.id})});
 sidecar.closeAllConnections();await new Promise<void>(resolve=>sidecar.close(()=>resolve()));
 server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
}

