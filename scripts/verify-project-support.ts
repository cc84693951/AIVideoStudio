import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFileSync} from "node:child_process";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"asset-takes-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+(server.address() as any).port;
async function api(route:string,method="GET",body?:any){
 const response=await fetch(base+route,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
 const value=await response.json() as any;assert(response.ok,JSON.stringify(value));return value;
}
try{
 const project=await api("/api/project","POST",{productName:"候选与溯源验收",style:"开箱测评",productCategory:"数码 3C"}),url="/api/project/"+project.id;
 const image=path.resolve("packages/desktop-app/src/media/pocket.png");
 const a=await api(url+"/assets","POST",{shotId:1,sourceUrl:image,type:"product_image",providerTaskId:"fixture-job-a"});
 assert.equal(a.selected,true);assert.equal((await fs.readFile(image)).equals(await fs.readFile(a.localFile)),true);
 const image2=path.resolve("packages/desktop-app/src/media/studio.jpg");
 const b=await api(url+"/assets","POST",{shotId:1,sourceUrl:image2,type:"user_upload"});
 const rows=await api(url+"/assets");
 assert.equal(rows.length,2);assert.equal(rows.filter((item:any)=>item.selected).length,1);assert(rows.find((item:any)=>item.id===b.id).selected);
 await api(url+"/assets","PATCH",{assetId:a.id});
 const current=await api(url);assert(Object.values(current.snapshot.edits).some((item:any)=>item.visualAssetPath===a.localFile));
 await api(url+"/assets","POST",{shotId:1,sourceUrl:image,type:"product_image",providerTaskId:"fixture-job-a"});
 assert.equal((await api(url+"/assets")).length,2,"same provider task cannot duplicate a take");
 const conflict=await fetch(base+url+"/assets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({shotId:1,scriptId:"obsolete",sourceUrl:image})});assert.equal(conflict.status,400);
 const video=path.join(directory,"source.mp4");
 execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","color=c=red:s=320x240:r=10:d=0.5","-f","lavfi","-i","color=c=blue:s=320x240:r=10:d=0.5","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0[v]","-map","[v]","-pix_fmt","yuv420p",video],{windowsHide:true});
 const dynamic=await api(url+"/assets","POST",{shotId:2,sourceUrl:video,type:"ai_generated",provider:"fixture",model:"fixture-video"});
 assert(dynamic.lastFrameUrl);const tail=await fetch(base+dynamic.lastFrameUrl);assert(tail.ok);
 const tailfile=path.join(path.dirname(dynamic.localFile),"last-frame.png");
 const pixel=execFileSync("ffmpeg",["-v","error","-i",tailfile,"-vf","scale=1:1","-f","rawvideo","-pix_fmt","rgb24","-frames:v","1","pipe:1"]);assert(pixel[2]>230&&pixel[0]<20,"tail must be the actual final blue frame");
 // Public attribution is preserved with a source, author and license; unknown
 // local materials remain explicitly unverified.
 await fs.writeFile(path.join(path.dirname(a.localFile),"attribution.json"),JSON.stringify({title:"原创实拍",creator:"Fixture author",license:"CC BY 4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sourceUrl:"https://example.com/source"}));
 const credits=await api(url+"/credits");assert(credits.assets.some((item:any)=>item.author==="Fixture author"&&!item.needsReview));assert(credits.assets.some((item:any)=>item.needsReview));
 const markdown=await (await fetch(base+url+"/credits?format=md&lang=en")).text();assert(markdown.includes("Fixture author"));assert(markdown.includes("Review required"));
 const metric=await api(url+"/metrics","POST",{platform:"抖音",views:100.8,likes:12,orders:3,note:"真实手工数据"});
 assert.equal(metric.metric.views,100);assert.equal(metric.metric.style,"开箱测评");
 await api(url,"PATCH",{productCategory:"后续分类"});
 const metrics=await api(url+"/metrics");assert.equal(metrics.metrics[0].category,"数码 3C","historical dimensions must be frozen");
 const shared=await api("/v1/storage/list?"+new URLSearchParams({lane:"commerce",prefix:"commerce/library/metrics/"}));assert(shared.some((row:any)=>row.value?.value?.projectId===project.id));
 await fs.writeFile(path.join(root,"素材候选与数据接口验收.json"),JSON.stringify({passed:true,directory,checks:["immutable image copies","two takes and explicit reselect","provider-task deduplication","script ownership guard","actual final video frame","CC-BY provenance","unknown authorization remains reviewable","frozen metrics","UI shared record store"]},null,2));
 console.log("PASS durable asset takes, video tail, attribution and shared frozen metrics",directory);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}

