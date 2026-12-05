import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {execFile,execFileSync} from "node:child_process";
import {promisify} from "node:util";
import {once} from "node:events";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {loadGatewayConfig} from "../packages/cloud-gateway/src/config.js";
import {saveModelSettings} from "../packages/cloud-gateway/src/model-settings.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"audio-ui-isolated-"));
process.env.STUDIO_STATE_ROOT=path.join(directory,"state");process.env.STUDIO_EXPORT_ROOT=path.join(directory,"outputs");process.env.STUDIO_GATEWAY_STATE_ROOT=path.join(directory,"gateway");
const sample=path.join(directory,"fixture-voice.wav");execFileSync(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-y","-f","lavfi","-i","sine=frequency=440:duration=1.2",sample],{windowsHide:true});
let translations=0;
const model=http.createServer(async(req,res)=>{
 res.setHeader("Content-Type","application/json");
 if(req.url==="/health"){res.end(JSON.stringify({status:"ok",registeredModels:[],activationRequired:false}));return;}
 if(req.url==="/v1/settings/models"){res.end(JSON.stringify({localOpenAiBaseUrl:modelBase+"/v1",localFastScriptModel:"fixture",localDefaultScriptModel:"fixture",hasKey:true}));return;}
 let raw="";for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw),data=JSON.parse(body.messages[1].content);
 translations++;
 res.setHeader("Content-Type","application/json");res.end(JSON.stringify({model:"fixture",choices:[{message:{content:JSON.stringify({shots:data.shots.map((shot:any,index:number)=>({shotId:shot.shotId,voiceover:index===0?"Show product details.":"See the details."}))})}}]}));
});
model.listen(0,"127.0.0.1");await once(model,"listening");const modelBase="http://127.0.0.1:"+(model.address() as any).port;
const config=loadGatewayConfig({stateDir:process.env.STUDIO_GATEWAY_STATE_ROOT,neowowCliMjsPath:null});saveModelSettings(config,{localOpenAiBaseUrl:modelBase+"/v1",localFastScriptModel:"fixture",localDefaultScriptModel:"fixture",localOpenAiApiKey:"fixture"});
const sidecar=createSidecarHttpServer({neowowCliMjsPath:null,gatewayStarter:async()=>{}});sidecar.listen(0,"127.0.0.1");await once(sidecar,"listening");const base="http://127.0.0.1:"+(sidecar.address() as any).port;
try{
 const result=await promisify(execFile)("python",["-X","utf8","scripts/verify-audio-ui.py"],{windowsHide:true,timeout:150000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_MODEL_FIXTURE:modelBase,STUDIO_AUDIO_FIXTURE:sample}});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);
 if(translations!==1)throw new Error("翻译请求次数异常："+translations);
}catch(error){process.stderr.write(String((error as any).stderr??"")+"\n"+((error as Error).stack??String(error)));process.exitCode=1;}finally{sidecar.closeAllConnections();model.closeAllConnections();await Promise.all([new Promise<void>(resolve=>sidecar.close(()=>resolve())),new Promise<void>(resolve=>model.close(()=>resolve()))]);}

