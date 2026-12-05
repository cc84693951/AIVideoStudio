import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"presenter-ui-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
let generations=0,starts=0;const statsFile=path.join(directory,"stats.json"),save=()=>fs.writeFile(statsFile,JSON.stringify({generations,starts}));
const upstream=http.createServer(async(req,res)=>{
 let text="";for await(const chunk of req)text+=chunk;const body=text?JSON.parse(text):{};
 res.setHeader("Content-Type","application/json");
 if(req.url==="/v1/images/generations"){generations++;await save();assert(body.prompt.includes("2 by 2"));res.end(JSON.stringify({data:[{b64_json:(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64")}]}));return;}
 if(req.url==="/rep/models/owner/sheet"){res.end(JSON.stringify({latest_version:{openapi_schema:{components:{schemas:{Input:{type:"object",required:["prompt"],properties:{prompt:{type:"string"}}}}}}}}));return;}
 if(req.url==="/rep/models/owner/sheet/predictions"){generations++;await save();res.end(JSON.stringify({id:"sheet-ui-async",status:"starting"}));return;}
 if(req.url==="/rep/predictions/sheet-ui-async"){res.end(JSON.stringify({id:"sheet-ui-async",status:"succeeded",output:["data:image/png;base64,"+(await fs.readFile("packages/desktop-app/src/media/pocket.png")).toString("base64")]}));return;}
 if(req.url==="/v1/models"){res.end(JSON.stringify({data:[{id:"gpt-image-2.6-flare",type:"image"}]}));return;}
 if(req.url==="/health"){res.end(JSON.stringify({registeredModels:[],activationRequired:false}));return;}
 if(req.url==="/v1/settings/models"){res.end(JSON.stringify({localOpenAiBaseUrl:"http://127.0.0.1:3000/v1",localFastScriptModel:"fixture-script",localDefaultScriptModel:"fixture-script",hasKey:false}));return;}
 res.statusCode=404;res.end("{}");
});
upstream.listen(0,"127.0.0.1");await once(upstream,"listening");const upstreamBase="http://127.0.0.1:"+(upstream.address() as any).port;
const server=createSidecarHttpServer({mediaPollIntervalMs:0,gatewayStarter:async()=>{starts++;await save();}});server.listen(0,"127.0.0.1");await once(server,"listening");await save();
try{
 const result=await promisify(execFile)("python",["scripts/verify-presenter-ui.py"],{windowsHide:true,timeout:180000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:"http://127.0.0.1:"+(server.address() as any).port,STUDIO_IMAGE_FIXTURE:upstreamBase,STUDIO_FIXTURE_STATS:statsFile}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);assert.equal(generations,2);assert.equal(starts,1);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).message);process.exitCode=1;}
finally{server.closeAllConnections();upstream.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));}

