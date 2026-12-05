import fs from "node:fs/promises";
import path from "node:path";
import {once} from "node:events";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"reference-ui-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");
const source=path.join(directory,"reference.mp4");
execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-f","lavfi","-i","color=c=white:s=160x240:r=30:d=2","-f","lavfi","-i","color=c=black:s=160x240:r=30:d=2","-f","lavfi","-i","color=c=yellow:s=160x240:r=30:d=2","-filter_complex","[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]","-map","[v]","-c:v","libx264","-pix_fmt","yuv420p",source],{windowsHide:true});
const server=createSidecarHttpServer();server.listen(0,"127.0.0.1");await once(server,"listening");
try{
 const result=await promisify(execFile)("python",["scripts/verify-reference-cuts-ui.py"],{windowsHide:true,timeout:150000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:"http://127.0.0.1:"+(server.address() as any).port,STUDIO_REFERENCE_VIDEO:source}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);
}catch(error){process.stderr.write((error as any).stderr??(error as Error).message);process.exitCode=1;}
finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

