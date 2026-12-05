import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"director-layout-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const server=createSidecarHttpServer({mediaPollIntervalMs:0,shotBatchIntervalMs:0});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
try{const response=await fetch(base+"/api/examples/camera-detail/create",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});const project=await response.json() as any;assert(response.ok,JSON.stringify(project));const ui=await promisify(execFile)("python",["scripts/verify-director-layout-ui.py"],{windowsHide:true,timeout:240000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:project.id}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
