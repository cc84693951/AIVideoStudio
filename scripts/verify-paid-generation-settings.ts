import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {BillingQuoteRequestSchema} from "@platform/contracts";
import {buildGatewayApp} from "../packages/cloud-gateway/src/server.js";
import {CreditBillingLedger} from "../packages/cloud-gateway/src/ledger-service.js";
import {UpstreamModelRouter} from "../packages/cloud-gateway/src/router-service.js";
import {loadGatewayConfig} from "../packages/cloud-gateway/src/config.js";
import {PaidGenerationSettings} from "../packages/cloud-gateway/src/paid-generation-settings.js";
import {NeowowCompatibility} from "../packages/agent-interface/src/neowow-compatibility.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"paid-settings-")),accountId="policy-fixture",deviceFingerprint="fixture-device",licenseKey="fixture-"+randomUUID();
const config=loadGatewayConfig({stateDir:directory,neowowAllowPaidDispatch:false,neowowCliMjsPath:null}),ledger=new CreditBillingLedger(path.join(directory,"ledger.sqlite"));ledger.seedAccount({id:accountId,licenseKey,initialPoints:5000,maxDevices:2});const router=new UpstreamModelRouter(ledger,config);let dispatches=0;
router.neowowProvider.submitConfirmedJob=async()=>{dispatches++;return {taskId:"fixture-task-"+dispatches,sessionId:"fixture-canvas",nodeKey:randomUUID()};};
const gateway=buildGatewayApp(ledger,router,randomUUID()+randomUUID()).app;
async function api(route:string,body?:any,expected=200,token?:string){const response=await gateway.inject({method:body?"POST":"GET",url:route,headers:{...(token?{Authorization:"Bearer "+token}:{})},payload:body});assert.equal(response.statusCode,expected,response.body);return response.json();}
function quote(points:number){const request=BillingQuoteRequestSchema.parse({accountId,deviceFingerprint,kind:"video_i2v",modelId:"neo-video-2-0",provider:"neowow",durationSec:5,resolution:"720p",canvasSessionId:"fixture-canvas"});return ledger.saveQuote(request,{providerResolved:"neowow",pricingSource:"neowow_live_dry_run",modelId:request.modelId,modelDisplayName:"Seedance fixture",kind:request.kind,aspectRatio:request.aspectRatio,resolution:request.resolution,durationSec:5,referenceSummary:"controlled protocol",estimatedPoints:points,currentBalancePoints:5000,upstreamAccountPoints:100000,sufficientBalance:true,warnings:[]});}
try{
 const {token}=await api("/v1/auth/activate",{licenseKey,deviceFingerprint});await api("/v1/settings/paid-generation",undefined,401);
 let state=await api("/v1/settings/paid-generation",undefined,200,token);assert.equal(state.enabled,false);assert.equal(state.authenticationReady,true);
 await api("/v1/settings/paid-generation",{enabled:true,expectedRevision:state.revision},400,token);assert.equal(config.neowowAllowPaidDispatch,false);
 state=await api("/v1/settings/paid-generation",{enabled:true,maxPointsPerTask:300,expectedRevision:state.revision,confirmed:true},200,token);assert.equal(dispatches,0,"Enabling never submits a job");
 const expensive=quote(400);await api("/v1/jobs/dispatch",{accountId,quoteId:expensive.quoteId,userConfirmed:true,confirmedPoints:400,idempotencyKey:randomUUID()},400,token);assert.equal(dispatches,0);assert.equal(ledger.getAccountOrThrow(accountId).heldPoints,0);
 const valid=quote(200),submission={accountId,quoteId:valid.quoteId,userConfirmed:true,confirmedPoints:200,idempotencyKey:randomUUID()};await api("/v1/jobs/dispatch",{...submission,userConfirmed:false},400,token);await api("/v1/jobs/dispatch",{...submission,confirmedPoints:199},400,token);assert.equal(dispatches,0);
 const job=await api("/v1/jobs/dispatch",submission,200,token);assert.equal(dispatches,1);
 state=await api("/v1/settings/paid-generation",{enabled:false,maxPointsPerTask:0,expectedRevision:state.revision},200,token);const replay=await api("/v1/jobs/dispatch",submission,200,token);assert.equal(replay.jobId,job.jobId);assert.equal(dispatches,1,"An existing receipt survives disabling or lowering the limit");
 await api("/v1/settings/paid-generation",{enabled:false,expectedRevision:0},409,token);
 const restoredConfig=loadGatewayConfig({stateDir:directory,neowowAllowPaidDispatch:false,neowowCliMjsPath:null}),restored=new PaidGenerationSettings(restoredConfig,true);assert.equal(restored.public().enabled,false);assert.equal(restored.public().maxPointsPerTask,0);
 const locked=new PaidGenerationSettings(restoredConfig,true,true);assert.throws(()=>locked.save({enabled:true,confirmed:true,expectedRevision:state.revision}),/已锁定/);assert.equal(restoredConfig.neowowAllowPaidDispatch,false);
 const anonymous=new PaidGenerationSettings(loadGatewayConfig({stateDir:path.join(directory,"anonymous"),neowowAllowPaidDispatch:false,neowowCliMjsPath:null}),false);assert.throws(()=>anonymous.save({enabled:true,confirmed:true,expectedRevision:0}),/设备鉴权/);
 for(const code of ["PAID_NEOWOW_CALL_BLOCKED","PAID_POINT_LIMIT_EXCEEDED"]){
  let attempts=0;const compatibility=new NeowowCompatibility(async(route)=>{if(route==="/v1/billing/quote")return quote(200);if(route==="/v1/jobs/dispatch"){attempts++;throw new Error(code+": fixture rejected before submission");}throw new Error("Unexpected route "+route);},path.join(directory,code));
  try{const estimate=await compatibility.preview({kind:"video",sessionId:"fixture-canvas",model:"neo-video-2-0",prompt:"Controlled policy recovery fixture",accountId,deviceFingerprint,duration:5},{projectId:randomUUID(),lane:"commerce"});await assert.rejects(compatibility.submit(estimate.token,true),new RegExp(code));assert.equal((await compatibility.status(estimate.token)).status,"REQUOTE");assert(compatibility.canRequote(estimate.token));compatibility.supersedeUnsubmitted([estimate.token]);assert.equal((await compatibility.submit(estimate.token,true)).status,"SUPERSEDED");assert.equal(attempts,1);}finally{compatibility.close();}
 }
 await fs.writeFile(path.join(root,"正式扣费开关与单次上限验收.json"),JSON.stringify({passed:true,directory,dispatches,checks:["real signed JWT required for settings","explicit acknowledgement required to enable","enabling produces zero submissions","point cap blocks before wallet hold and provider","per-task userConfirmed and exact points still mandatory","one controlled submission and durable receipt reuse after disabling/lowering cap","revision conflict and persisted limits","host lock and unauthenticated gateway cannot enable"],fixtures:"isolated signed gateway; CLI unavailable and provider submission replaced with an in-memory receipt, no real generation"},null,2));console.log("PASS authenticated paid settings, explicit acknowledgement, cap, confirmation and original receipt replay");
}finally{await gateway.close();}
