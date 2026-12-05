import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {once} from "node:events";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"carousel-cards-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,body?:any){const r=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});const v=await r.json() as any;assert(r.ok,JSON.stringify(v));return v;}
try{
 const project=await api("/api/project?lane=topic",{productName:"卡片文案 %{metadata} 与引号 '",productDescription:"给定资料",lane:"topic"});
 const url="/api/project/"+project.id;
 await api(url+"/import-script",{script:"第一段真实的旁白。第二段保留全部内容。",title:"完整图文"});
 const defaults=await api(url+"/carousel",{});
 assert.equal(defaults.count,3);assert.equal(defaults.cards.length,3);assert(!defaults.mp4Path);
 const results=[];
 for(const [index,card] of defaults.cards.entries()){
  const response=await fetch(base+card);assert(response.ok);assert.equal(response.headers.get("content-type"),"image/png");
  const file=path.join(directory,"card-"+index+".png");await fs.writeFile(file,Buffer.from(await response.arrayBuffer()));
  const metadata=JSON.parse(execFileSync("ffprobe",["-v","error","-show_entries","stream=width,height","-of","json",file],{encoding:"utf8"})).streams[0];
  assert.deepEqual([metadata.width,metadata.height],[1080,1440]);results.push(file);
 }
 const custom=await api(url+"/carousel",{width:801,height:1001,theme:"light"});
 const metadata=JSON.parse(execFileSync("ffprobe",["-v","error","-show_entries","stream=width,height","-of","json",custom.files[0]],{encoding:"utf8"})).streams[0];assert.deepEqual([metadata.width,metadata.height],[801,1001]);
 const huge="完整保留文案".repeat(1000)+"最后一句";
 await api(url+"/import-script",{script:huge,title:"长文卡片"});
 const long=await api(url+"/carousel",{width:360,height:480,theme:"coral"});
 const content=JSON.parse(await fs.readFile(path.join(long.directory,"carousel-content.json"),"utf8"));
 assert.equal(content.pages.slice(1).map((p:any)=>p.text.replace(/\n/g,"")).join(""),huge);
 assert(long.count>2);
 await fs.writeFile(path.join(root,"小红书图文卡片验收.json"),JSON.stringify({passed:true,defaults:results,customSize:[801,1001],longTextPages:long.count,allNarrationRetained:true,output:"PNG image cards"},null,2));
 console.log("PASS carousel image-card API, defaults, odd custom dimensions, complete long narration",directory);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}

