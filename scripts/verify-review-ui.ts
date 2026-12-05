import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {once} from "node:events";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const file=path.resolve("实片验收/功能对齐验收/ui-completion-state/gateway/model-settings.json");
fs.mkdirSync(path.dirname(file),{recursive:true});
const old=fs.existsSync(file)?fs.readFileSync(file):undefined;
let restored=false;
function restore(){if(restored)return;restored=true;if(old)fs.writeFileSync(file,old);else if(fs.existsSync(file))fs.unlinkSync(file);}
process.on("exit",restore);
const server=http.createServer(async(req,res)=>{
 let raw="";for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);let value;
 if(Array.isArray(body.messages[1].content)){
  value={version:1,summary:"夹具演示：采样画面需要复核。",overall:70,confidence:.7,verdict:"review",dimensions:["visual-fidelity","temporal-coherence","shot-alignment","subject-fidelity","action-binding","continuity","text-integrity"].map(id=>({id,score:70,confidence:.8,summary:"协议夹具数据",evidence:[]})),issues:[]};
 }else value={verdicts:[{judge:"voice",issues:[{shotId:1,issue:"口播可更自然",tier:"default"}]}],rewrites:[{shotId:1,voiceover:"看看商品原图。",tier:"default"}],descriptionRewrites:[],summary:"协议夹具：请手动选择修改。"};
 res.setHeader("Content-Type","application/json");res.end(JSON.stringify({model:"fixture",choices:[{message:{content:JSON.stringify(value)}}]}));
});
server.listen(0,"127.0.0.1");await once(server,"listening");
fs.writeFileSync(file,JSON.stringify({localOpenAiBaseUrl:"http://127.0.0.1:"+(server.address() as any).port+"/v1",localFastScriptModel:"fixture",localDefaultScriptModel:"fixture",localOpenAiApiKey:"fixture"}));
try{
 const result=await promisify(execFile)("python",["scripts/verify-review-ui.py"],{windowsHide:true,timeout:120000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1"}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);
}finally{restore();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

