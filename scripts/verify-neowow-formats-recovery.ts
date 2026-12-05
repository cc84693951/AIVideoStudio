import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import {once} from "node:events";
import {execFileSync,execFile} from "node:child_process";
import {promisify} from "node:util";
import {CreditBillingLedger} from "../packages/cloud-gateway/src/ledger-service.js";
import {UpstreamModelRouter} from "../packages/cloud-gateway/src/router-service.js";
import {loadGatewayConfig} from "../packages/cloud-gateway/src/config.js";
import {downloadJobResult} from "../packages/cloud-gateway/src/job-download.js";
import {createSidecarHttpServer} from "../packages/agent-interface/src/sidecar-server.js";
import {validateSvg} from "../packages/core-renderer/src/vector-image.js";
import {persistAssetCandidate} from "../packages/agent-interface/src/asset-candidates.js";
const root=path.resolve("实片验收/功能对齐验收"),directory=await fs.mkdtemp(path.join(root,"neo-formats-recovery-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const gif=path.join(directory,"fixture.gif"),svg=path.join(directory,"fixture.svg");execFileSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc=size=96x64:rate=4:duration=1",gif],{windowsHide:true});
const svgBytes=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64"><rect width="48" height="32" fill="#ff0000"/><rect x="48" width="48" height="32" fill="#00ff00"/><text x="4" y="55" font-size="13">SVG</text></svg>');await fs.writeFile(svg,svgBytes);
let fetches=0,expired=false,polls=0,dispatches=0,quotes=0,currentQuote:any,outputKind="svg";
const media=http.createServer(async(req,res)=>{fetches++;if(expired)return res.writeHead(410).end();res.writeHead(200,{"Content-Type":req.url==="/svg"?"image/svg+xml":"image/gif"}).end(await fs.readFile(req.url==="/svg"?svg:gif));});media.listen(0,"127.0.0.1");await once(media,"listening");const mediaBase="http://127.0.0.1:"+(media.address() as any).port;
const config=loadGatewayConfig({stateDir:path.join(directory,"gateway"),neowowAllowPaidDispatch:false});await fs.mkdir(config.stateDir,{recursive:true});const ledger=new CreditBillingLedger(path.join(config.stateDir,"ledger.sqlite"));ledger.seedAccount({id:"format-account",licenseKey:"format-license",initialPoints:10000});
const router=new UpstreamModelRouter(ledger,config);router.neowowProvider.pollTaskOnce=async(taskId,sessionId)=>{polls++;assert.equal(sessionId,"original-canvas");assert(taskId.startsWith("neo-original-"));return {status:"SUCCESS",resultUrls:[mediaBase+"/"+taskId.split("-").at(-1)]};};router.neowowProvider.submitConfirmedJob=async()=>{throw new Error("TEST MUST NEVER GENERATE");};
const transport=async(route:string,method?:string,body?:any)=>{
 if(route==="/v1/billing/quote"){quotes++;const request={...body,accountId:"format-account"};currentQuote=ledger.saveQuote(request,{providerResolved:"neowow",pricingSource:"neowow_live_dry_run",modelId:request.modelId,modelDisplayName:"Protocol fixture",kind:request.kind,aspectRatio:request.aspectRatio,resolution:request.resolution,estimatedPoints:96,currentBalancePoints:ledger.getAccountSnapshot("format-account").availablePoints,upstreamAccountPoints:100000,sufficientBalance:true,referenceSummary:"none",warnings:[]});return currentQuote;}
 if(route==="/v1/jobs/dispatch"){dispatches++;ledger.beginDispatch({quoteId:body.quoteId,accountId:body.accountId,userConfirmed:true,idempotencyKey:body.idempotencyKey});throw new Error("fixture response lost before gateway task receipt saved");}
 if(route==="/v1/jobs/recover")return router.recoverDispatchedNeowowJob(body);
 if(route.startsWith("/v1/account/"))return ledger.listJobs("format-account");
 if(route.endsWith("/poll"))return router.pollDispatchedJob(route.split("/")[3]);
 if(route.endsWith("/download"))return downloadJobResult(ledger,config,route.split("/")[3],body.index);
 throw new Error("Unexpected fixture transport "+route);
};
const server=createSidecarHttpServer({mediaPollIntervalMs:0,neowowTransport:transport});server.listen(0,"127.0.0.1");await once(server,"listening");const base="http://127.0.0.1:"+(server.address() as any).port;
async function request(body:any){const response=await fetch(base+"/api/neowow?lane=commerce",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});return {response,data:await response.json() as any};}
async function api(route:string,body?:any){const response=await fetch(base+route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});const result=await response.json() as any;assert(response.ok,JSON.stringify(result));return result;}
try{
 for(const unsafe of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>','<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///C:/secret.png"/></svg>','<!DOCTYPE svg [<!ENTITY test SYSTEM "file:///C:/secret">]><svg xmlns="http://www.w3.org/2000/svg">&test;</svg>','<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:url(https://remote.example/x)}</style></svg>','<svg xmlns="http://www.w3.org/2000/svg" width="90000" height="90000"/>','<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>'])assert.throws(()=>validateSvg(Buffer.from(unsafe)));
 const product=await api("/api/examples/camera-detail/create",{}),other=await api("/api/examples/camera-detail/create",{});
 let recoveryToken="";
 for(const format of ["svg","gif"]){
  expired=false;const preview=await request({action:"preview",kind:"image",projectId:product.id,shotId:"import-0",sessionId:"original-canvas",model:"gpt-image-2.6-flare",prompt:"fixture artwork",size:"1K",outputFormat:format,accountId:"format-account",deviceFingerprint:"format-device"});assert(preview.response.ok,JSON.stringify(preview.data));const token=preview.data.token;
  assert.equal((await request({action:"recover",projectId:product.id,token,taskId:"neo-original-"+format})).response.status,400,"unsubmitted quote must never recover");
  assert.equal((await request({action:"submit",token,confirmed:true})).response.status,400);assert.equal(ledger.getAccountSnapshot("format-account").heldPoints,96);
  assert.equal((await request({action:"recover",projectId:other.id,token,taskId:"neo-original-"+format})).response.status,400);
  if(format==="gif"){recoveryToken=token;break;}
  const attached=await request({action:"recover",projectId:product.id,token,taskId:"neo-original-"+format});assert(attached.response.ok,JSON.stringify(attached.data));assert.equal(attached.data.status,"SUCCESS");assert.equal(ledger.getAccountSnapshot("format-account").heldPoints,0);
  const statusResponse=await request({action:"status",token});assert(statusResponse.response.ok,JSON.stringify(statusResponse.data));const status=statusResponse.data;assert.equal(status.files.length,1);const file=status.files[0];assert(file.originalFile.endsWith(".svg"));assert(file.file.endsWith(".png"));assert.deepEqual(await fs.readFile(file.originalFile),svgBytes);
  const rgba=execFileSync("ffmpeg",["-v","error","-i",file.file,"-frames:v","1","-f","rawvideo","-pix_fmt","rgba","-"],{windowsHide:true});assert.deepEqual([...rgba.subarray((5*96+5)*4,(5*96+5)*4+4)],[255,0,0,255]);assert.equal(rgba[(60*96+90)*4+3],0);
  const download=await fetch(base+file.originalUrl);assert.equal(download.headers.get("content-type"),"image/svg+xml");assert(download.headers.get("content-security-policy")?.includes("sandbox"));
  const count=fetches;expired=true;await fs.unlink(file.file);const restored=(await request({action:"status",token})).data;assert(restored.files[0].file.endsWith(".png"));assert.equal(fetches,count,"cached original must survive upstream URL expiry");
  const points=ledger.getAccountSnapshot("format-account").availablePoints;assert((await request({action:"recover",projectId:product.id,token,taskId:"neo-original-svg"})).response.ok);assert.equal(ledger.getAccountSnapshot("format-account").availablePoints,points);assert.equal((await request({action:"recover",projectId:product.id,token,taskId:"neo-original-other"})).response.status,400);
 }
 expired=false;
 const ui=await promisify(execFile)("python",["scripts/verify-neowow-recovery-ui.py"],{windowsHide:true,timeout:150000,encoding:"utf8",env:{...process.env,PYTHONUTF8:"1",STUDIO_FIXTURE_BASE:base,STUDIO_FIXTURE_PROJECT:product.id,STUDIO_FIXTURE_RECEIPT:recoveryToken}});process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
 const gifReceipt=(await api("/api/neowow?kind=receipts&projectId="+product.id)).receipts.find((item:any)=>item.token===recoveryToken);assert.equal(gifReceipt.files.length,1);const result=gifReceipt.files[0];assert(result.file.endsWith(".mp4"));assert(result.originalFile.endsWith(".gif"));assert.deepEqual(await fs.readFile(result.originalFile),await fs.readFile(gif));assert(result.lastFramePath);const metadata=JSON.parse(execFileSync("ffprobe",["-v","error","-show_format","-show_streams","-of","json",result.file],{windowsHide:true,encoding:"utf8"}));assert(Number(metadata.format.duration)>.8);
 const adoption=await api("/api/project/"+product.id+"/assets",{shotId:"import-0",sourceUrl:result.originalFile,type:"ai_generated",provider:"neowow",providerTaskId:"neowow:"+recoveryToken,select:false});assert(adoption.originalUrl);assert(adoption.localFile.endsWith(".mp4"));assert.equal(ledger.getAccountSnapshot("format-account").heldPoints,0);assert.equal(ledger.getAccountSnapshot("format-account").availablePoints,9808);assert.equal(dispatches,2);assert.equal(quotes,2);
 await fs.writeFile(path.join(root,"NeoWoW动图矢量与原任务恢复验收.json"),JSON.stringify({passed:true,directory,polls,protocolDispatchAttempts:dispatches,checks:["actual GIF bytes preserved and animated MP4 usable candidate","actual SVG original download and transparent PNG raster pixel checks","SVG XML parser rejects scripts external URLs DTD and invalid or oversized canvas","only submitted unknown receipt can recover","original account device canvas quote and hold reused","cross-project or changed task rejected","terminal settlement happens once without new quote or generation","missing raster rebuilds from original cache after upstream expiry","actual GUI binds original task and downloads/adopts its result","no real NeoWoW paid dispatch performed; controlled protocol fixtures"]},null,2));console.log("PASS GIF/SVG actual decoding, original downloads, cache restore and original-task recovery with atomic settlement");
}catch(error){process.stderr.write((error as any).stderr??(error as Error).stack??String(error));process.exitCode=1;}finally{server.closeAllConnections();media.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>media.close(()=>resolve()));ledger.close();}
