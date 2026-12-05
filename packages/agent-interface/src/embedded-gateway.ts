import path from "node:path";
import {mkdir} from "node:fs/promises";
import {z} from "zod";
import {studioStateRoot} from "./studio-paths.js";
import {embeddedIdentity} from "./embedded-identity.js";
import type {FastifyInstance} from "fastify";
import type {CreditBillingLedger} from "../../cloud-gateway/src/ledger-service.js";
import type {GatewayRuntimeConfig} from "../../cloud-gateway/src/config.js";
let owned:{port:number;app:FastifyInstance;ledger:CreditBillingLedger;config:GatewayRuntimeConfig;authenticated:boolean}|undefined;
let starting:Promise<undefined|(()=>Promise<void>)>|undefined,transition:Promise<unknown>=Promise.resolve();
export function embeddedGatewayStatus(){return {available:!!owned,authenticationEnabled:owned?.authenticated===true};}
async function boot(port:number){
 const [{buildGatewayApp},{loadGatewayConfig},{CreditBillingLedger},{UpstreamModelRouter}]=await Promise.all([
  import("../../cloud-gateway/src/server.js"),import("../../cloud-gateway/src/config.js"),import("../../cloud-gateway/src/ledger-service.js"),import("../../cloud-gateway/src/router-service.js"),
 ]);
 process.env.STUDIO_GATEWAY_STATE_ROOT??=path.join(studioStateRoot(),"gateway");process.env.STUDIO_EMBEDDED_GATEWAY="1";
 const config=loadGatewayConfig({stateDir:process.env.STUDIO_GATEWAY_STATE_ROOT,neowowAllowPaidDispatch:false});await mkdir(config.stateDir,{recursive:true});
 const identity=await embeddedIdentity(config.stateDir),ledger=new CreditBillingLedger(path.join(config.stateDir,"ledger.sqlite"));
 try{
  ledger.seedAccount({id:"acc_demo_001",licenseKey:identity?.license??"STUDIO-LOCAL-WORKSPACE",initialPoints:5000,maxDevices:3});
  if(identity)ledger.replaceLocalLicense("acc_demo_001",identity.license);
  const {app}=buildGatewayApp(ledger,new UpstreamModelRouter(ledger,config),identity?.secret??"");
  try{await app.listen({host:"127.0.0.1",port});}catch(error){await app.close();throw error;}
  owned={port,app,ledger,config,authenticated:!!identity};process.stdout.write("[sidecar] 本机模型网关已启动，端口 "+port+"\n");
 }catch(error){try{ledger.close();}catch{}throw error;}
}
export function startEmbeddedGateway(){
 const port=Number(process.env.STUDIO_GATEWAY_PORT??4310);
 if(!Number.isInteger(port)||port<1024||port>65535)return Promise.reject(new Error("本机网关端口无效"));
 if(owned?.port===port)return Promise.resolve(undefined);if(starting)return starting;
 const operation=(async()=>{
  let occupied=false;
  try{const response=await fetch("http://127.0.0.1:"+port+"/health",{signal:AbortSignal.timeout(1200)});occupied=true;const value=await response.json() as {registeredModels?:unknown;instanceId?:string;pid?:number};if(Array.isArray(value.registeredModels)&&(!process.env.STUDIO_NATIVE_INSTANCE||value.instanceId===process.env.STUDIO_NATIVE_INSTANCE&&value.pid===process.pid))return undefined;}catch{}
  if(occupied)throw new Error("本机模型网关端口已被其他服务占用");if(owned)throw new Error("本进程已有内置网关，请先关闭原服务");
  await boot(port);
  return async()=>{if(owned?.port===port){const previous=owned;owned=undefined;await previous.app.close();}};
 })().finally(()=>{starting=undefined;});starting=operation;return operation;
}
export function activateEmbeddedDevice(raw:unknown){
 const request=z.object({deviceFingerprint:z.string().min(6).max(512),confirmed:z.boolean().optional()}).strict().parse(raw);
 const operation=transition.catch(()=>{}).then(async()=>{
  if(!owned)throw new Error("当前不是本进程管理的内置网关，请使用现有网关的设备激活");
  let identity=await embeddedIdentity(owned.config.stateDir);
  if(!owned.authenticated){
   if(request.confirmed!==true)throw new Error("请明确确认启用本机设备鉴权；此操作不会开启扣费");
   if(owned.ledger.getAccountOrThrow("acc_demo_001").heldPoints||owned.ledger.listJobs("acc_demo_001").some(job=>job.status==="PENDING"))throw new Error("仍有待核对的生成任务，请先处理原任务再启用设备鉴权");
   const {PaidGenerationSettings}=await import("../../cloud-gateway/src/paid-generation-settings.js"),policy=new PaidGenerationSettings(owned.config,false);policy.save({enabled:false,maxPointsPerTask:policy.public().maxPointsPerTask,expectedRevision:policy.public().revision});
   identity=await embeddedIdentity(owned.config.stateDir,true);const previous=owned,port=owned.port;await previous.app.close();owned=undefined;await boot(port);
  }
  if(!owned||!identity)throw new Error("本机设备身份尚未就绪，请重启工作台后恢复");
  const result=owned.ledger.activateDevice({licenseKey:identity.license,deviceFingerprint:request.deviceFingerprint,osPlatform:"windows",appVersion:"0.3.0"});
  const {issueActivationToken}=await import("../../cloud-gateway/src/activation-token.js");return {accountId:result.accountId,token:issueActivationToken(result.accountId,request.deviceFingerprint,identity.secret),deviceFingerprint:request.deviceFingerprint,availablePoints:result.availablePoints};
 });transition=operation.catch(()=>{});return operation;
}
