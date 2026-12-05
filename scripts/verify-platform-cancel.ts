import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {registerStudioOutput,registeredStudioOutput} from "../packages/agent-interface/src/output-registry.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"platform-cancel-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const source=path.join(directory,"owned-source.mp4");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc2=s=300x100:r=30:d=120","-c:v","libx264","-preset","ultrafast","-pix_fmt","yuv420p",source],{windowsHide:true});registerStudioOutput(source);
const hash=createHash("sha256").update(await fs.readFile(source)).digest("hex"),execute=promisify(execFile);
async function children(){const result=await execute("powershell.exe",["-NoProfile","-Command",`[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\nGet-CimInstance Win32_Process -Filter "ParentProcessId=${process.pid}" | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress`],{windowsHide:true,timeout:15000});const value=result.stdout.trim()?JSON.parse(result.stdout):[];return (Array.isArray(value)?value:[value]).filter(item=>item.CommandLine?.includes(source)&&item.CommandLine?.includes("video.partial.mp4"));}
const server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port,controller=new AbortController();let ownedPid:number|undefined;
try{
 const pending=fetch(base+"/v1/render/platform",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({source,ratio:"9:16",framing:{mode:"blur"}}),signal:controller.signal}).then(response=>({response}),error=>({error}));
 let ended:any;void pending.then(value=>{ended=value;});
 let running:any,deadline=Date.now()+20000;do{running=(await children())[0];if(running)break;await new Promise(resolve=>setTimeout(resolve,200));}while(Date.now()<deadline);
 if(!running)throw new Error("No owned encoder found during encoding: "+JSON.stringify(ended?.response?{status:ended.response.status,body:await ended.response.text()}:ended));ownedPid=running.ProcessId;controller.abort();const result=await pending;assert("error" in result);
 deadline=Date.now()+10000;while((await children()).some(item=>item.ProcessId===ownedPid)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,200));assert(!(await children()).some(item=>item.ProcessId===ownedPid),"Cancelled HTTP request left encoder alive");
 const outputs=(await fs.readdir(directory,{withFileTypes:true})).filter(item=>item.isDirectory()&&item.name.startsWith("platform-"));assert(outputs.length>0);
 for(const output of outputs){const dir=path.join(directory,output.name),deadline=Date.now()+5000;while((await fs.readdir(dir)).some(name=>name==="video.mp4"||name==="video.partial.mp4")&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));assert(!(await fs.readdir(dir)).some(name=>name==="video.mp4"||name==="video.partial.mp4"));assert(!registeredStudioOutput(path.join(dir,"video.mp4")));}
 assert.equal(createHash("sha256").update(await fs.readFile(source)).digest("hex"),hash);
 const preview=await fetch(base+"/v1/render/platform/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({source,ratio:"1:1",framing:"fit"})});assert(preview.ok,"Cancelled encoding did not release shared render slot");
 await fs.writeFile(path.join(root,"平台导出取消与进程退出验收.json"),JSON.stringify({passed:true,directory,parentPid:process.pid,ownedEncoderPid:ownedPid,checks:["actual encoder verified by parent PID and exact owned input/output command","HTTP abort terminates actual FFmpeg process","no final or partial MP4 remains","incomplete file never registered for download","original SHA256 preserved","shared render slot released for next preview"]},null,2));console.log("PASS HTTP cancel kills exact owned encoder, removes partial output and releases render slot");
}finally{controller.abort();for(const child of await children())if(child.ProcessId===ownedPid)try{process.kill(child.ProcessId);}catch{}server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
