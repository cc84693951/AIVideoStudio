import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {execFile,execFileSync,spawn} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {AGENT_COMPAT_TOOLS,invokeAgentCompatibility} from "../packages/agent-interface/src/agent-compat.js";
const execute=promisify(execFile),root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"agent-compat-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const voice=path.join(directory,"voice.wav");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","sine=frequency=440:duration=1.5","-ar","48000","-ac","2",voice],{windowsHide:true});
const server=createSidecarHttpServer({mediaPollIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;process.env.STUDIO_SIDECAR_URL=base;
async function api(request:any){const response=await fetch(base+request.path,{method:request.method??"GET",headers:request.body?{"Content-Type":"application/json"}:undefined,body:request.body?JSON.stringify(request.body):undefined});const type=response.headers.get("content-type")??"",result=type.includes("json")?await response.json():{text:await response.text(),contentType:type};if(!response.ok)throw Object.assign(new Error(JSON.stringify(result)),{statusCode:response.status,result});return result as any;}
const node=process.execPath,cli=["--import","tsx","packages/agent-interface/src/cli.ts"];
try{
 const original=JSON.parse(await fs.readFile(path.join(root,"ClipForge-MCP公开工具契约.json"),"utf8")).tools;
 assert.equal(original.length,30);assert.deepEqual(AGENT_COMPAT_TOOLS.map(tool=>tool.name).sort(),original.map((tool:any)=>tool.name).sort());
 for(const tool of AGENT_COMPAT_TOOLS){const source=original.find((item:any)=>item.name===tool.name);assert.deepEqual(Object.keys(tool.inputSchema.properties).sort(),Object.keys(source.inputSchema.properties).sort(),tool.name);assert.deepEqual([...tool.inputSchema.required].sort(),[...source.inputSchema.required??[]].sort(),tool.name);}
 const calls:any[]=[];const capture=async(request:any)=>{calls.push(request);return {passed:true};};
 await invokeAgentCompatibility("clipforge_transcript_edit",{projectId:"p",mediaId:"m",baseRevision:0,operationId:"edit-one",plan:{version:1}},capture);assert.equal(calls.pop().body.action,"preview");
 await invokeAgentCompatibility("clipforge_master",{projectId:"p"},capture);assert.equal(calls.pop().path,"/api/project/p/mastering");assert.equal(calls.length,0);
 await assert.rejects(()=>invokeAgentCompatibility("clipforge_get_video",{projectId:"p",unknown:true},capture));assert.equal(calls.length,0);
 const product=await api({path:"/api/project",method:"POST",body:{productName:"可核实商品",brandName:"样例",price:"¥199",productDescription:"独立测试商品",images:["data:image/png;base64,"+(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64")]}});
 await invokeAgentCompatibility("clipforge_import_script",{projectId:product.id,script:"查看商品细节。",title:"命令兼容实片"},api);
 const before=await api({path:"/api/project/"+product.id});before.snapshot.stems.voiceStemPath=voice;
 for(const point of before.snapshot.sku.sellingPoints)point.durationSec=.4;before.snapshot.sku.golden3sHook.durationSec=1.5;before.snapshot.sku.closingCta.durationSec=.4;
 await api({path:"/api/project/"+product.id,method:"PATCH",body:{snapshot:before.snapshot}});
 const begin=Date.now(),queued=await invokeAgentCompatibility("clipforge_compose",{projectId:product.id,autoFillStock:false,wait:false,quality:"fast",captionPreset:"bold",bgm:true,bgmMood:"energetic",bgmDuck:true,bgmVolume:.24,audioStems:true,productCard:true,aiDisclosure:true,ctaText:"查看商品详情"},api);
 assert(queued.queueTaskId);assert(Date.now()-begin<5000,"wait:false did not return immediately");
 let completed:any;const deadline=Date.now()+150000;
 do{await new Promise(resolve=>setTimeout(resolve,400));completed=await invokeAgentCompatibility("clipforge_get_video",{projectId:product.id,compositionId:queued.id},api);if(["failed","interrupted"].includes(completed.status))throw new Error(completed.error);}while(completed.status!=="done"&&Date.now()<deadline);
 assert.equal(completed.status,"done",JSON.stringify(completed));assert.equal(completed.id,queued.id);assert((await fs.stat(completed.mp4Path)).size>1000);
 const timeline=JSON.parse(await fs.readFile(completed.timelinePath,"utf8"));assert.equal(timeline.captionPreset,"bold_punchcard");assert.equal(timeline.quality,"fast");assert.equal(timeline.bgmMood,"tech_pulse");assert.equal(timeline.bgmVolume,.24);assert.equal(timeline.ducking,true);assert.equal(timeline.brand.outroText,"查看商品详情");assert(timeline.productCard);assert(timeline.overlays.some((item:any)=>item.id==="agent-aigc-disclosure"));assert.deepEqual(timeline.audioStems.map((item:any)=>item.role).sort(),["bgm","voice"]);
 for(const stem of timeline.audioStems){const response=await fetch(base+stem.url);assert(response.ok);const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.toString("ascii",0,4),"RIFF");assert(bytes.length>1000);}
 assert((await fetch(base+completed.timelineUrl)).ok);
 const after=await api({path:"/api/project/"+product.id});assert.deepEqual(after.snapshot.style,before.snapshot.style,"One composition must not overwrite saved editor style");
 const listed=await execute(node,[...cli,"list"],{windowsHide:true,encoding:"utf8",timeout:20000});assert(JSON.parse(listed.stdout).some((item:any)=>item.id===product.id));
 const voiceList=await execute(node,[...cli,"voices"],{windowsHide:true,encoding:"utf8",timeout:20000});assert(JSON.parse(voiceList.stdout).voices.length>=14);
 const read=await execute(node,[...cli,"get","--project",product.id],{windowsHide:true,encoding:"utf8",timeout:20000});assert.equal(JSON.parse(read.stdout).id,queued.id);
 const help=await execute(node,[...cli,"--help"],{windowsHide:true,encoding:"utf8",timeout:20000});assert(help.stdout.includes("transcript-edit"));
 const child=spawn(node,["--import","tsx","packages/agent-interface/src/mcp-server.ts"],{windowsHide:true,stdio:["pipe","pipe","pipe"]});let stdout="",stderr="";child.stdout.on("data",chunk=>stdout+=chunk);child.stderr.on("data",chunk=>stderr+=chunk);
 child.stdin.end([JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list"}),JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"clipforge_get_video",arguments:{projectId:product.id}}})].join("\n")+"\n");
 const timer=setTimeout(()=>child.kill(),20000);await once(child,"exit");clearTimeout(timer);const replies=stdout.trim().split("\n").map(line=>JSON.parse(line));assert.equal(replies.find(reply=>reply.id===1).result.tools.filter((tool:any)=>tool.name.startsWith("clipforge_")).length,30,stderr);assert.equal(JSON.parse(replies.find(reply=>reply.id===2).result.content[0].text).id,queued.id);
 await fs.writeFile(path.join(root,"CLI与MCP同名操作及合成参数验收.json"),JSON.stringify({passed:true,directory,compositionId:queued.id,scope:"real local API, actual FFmpeg MP4 and WAV, subprocess CLI and MCP; no paid upstream",checks:["all 30 public MCP names, properties and required fields match","transcript edit defaults to preview","master defaults to analysis","unknown arguments rejected","explicit wait:false returns durable composition immediately","get_video reads same queued composition","actual MP4 with requested captions, music, ducking, CTA, disclosure and product card","separate downloadable voice and BGM WAV files","frozen render overrides preserve editor settings","CLI list voices get and help via real process","MCP tools/list and tools/call via real stdio process"]},null,2));
 console.log("PASS 30 MCP contracts, CLI process calls, async MP4, product card, render options and WAV stems");
}catch(error){process.stderr.write((error as Error).stack??String(error));process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
