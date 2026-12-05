import {z} from "zod";
import {DatabaseSync} from "node:sqlite";
import {existsSync,mkdirSync} from "node:fs";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {BillingQuoteRequestSchema,BillingQuoteResponseSchema} from "@platform/contracts";
import {studioStateRoot} from "./studio-paths.js";
import {startEmbeddedGateway} from "./embedded-gateway.js";
import {NeowowCliProvider} from "../../cloud-gateway/src/providers/neowow-cli-provider.js";
import {loadGatewayConfig} from "../../cloud-gateway/src/config.js";
import {registeredStudioAsset,registeredStudioOutput,registerStudioAsset} from "./output-registry.js";
import {persistAssetCandidate} from "./asset-candidates.js";
import type {TaskBinding} from "./external-media-tasks.js";
type Transport=(route:string,method?:string,body?:any,authorization?:string)=>Promise<any>;
type Row={token:string;kind:string;request:string;quote:string;binding:string;status:string;job:string|null;files:string|null;error:string|null;created:string;updated:string};
export class NeowowCompatibility{
 private db:DatabaseSync;private closeGateway?:()=>Promise<void>;private started?:Promise<void>;private inFlight=new Map<string,Promise<any>>();private statusInFlight=new Map<string,Promise<any>>();private closed=false;
 private cli:NeowowCliProvider;
 constructor(private transport?:Transport,directory=studioStateRoot(),private catalog?:(kind:string,language?:string,videoMode?:string)=>Promise<any>){
  mkdirSync(directory,{recursive:true});this.db=new DatabaseSync(path.join(directory,"neowow-receipts.sqlite"));
  this.db.exec("PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS neowow_receipts(token TEXT PRIMARY KEY,kind TEXT NOT NULL,request TEXT NOT NULL,quote TEXT NOT NULL,binding TEXT NOT NULL,status TEXT NOT NULL,job TEXT,files TEXT,error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL)");
  this.db.exec("CREATE TABLE IF NOT EXISTS neowow_text_nodes(id TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,request TEXT NOT NULL,binding TEXT NOT NULL,status TEXT NOT NULL,node_key TEXT,error TEXT,created TEXT NOT NULL)");this.db.prepare("UPDATE neowow_text_nodes SET status='unknown',error=? WHERE status='writing'").run("上次文本写入中断，请核对原节点，不会自动重建");
  // A second submit is never used to recover an interrupted request.
  this.db.prepare("UPDATE neowow_receipts SET status='unknown',error=? WHERE status='dispatching'").run("上次提交中断，请查询原任务收据");
  this.cli=new NeowowCliProvider(loadGatewayConfig({stateDir:process.env.STUDIO_GATEWAY_STATE_ROOT??path.join(directory,"gateway"),neowowAllowPaidDispatch:false}));
 }
 private async call(route:string,method="GET",body?:any,authorization?:string){
  if(this.transport)return this.transport(route,method,body,authorization);
  if(!this.started)this.started=startEmbeddedGateway().then(close=>{this.closeGateway=close;});
  await this.started;
  const port=Number(process.env.STUDIO_GATEWAY_PORT??4310);
  const response=await fetch("http://127.0.0.1:"+port+route,{method,headers:{"Content-Type":"application/json",...(authorization?{Authorization:authorization}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(180000),redirect:"error"});
  const data=await response.json() as any;if(!response.ok)throw Object.assign(new Error(data.error??"NeoWoW网关请求失败"),{statusCode:response.status});return data;
 }
 private exposeText(row:any){return {id:row.id,...JSON.parse(row.request),...JSON.parse(row.binding),status:row.status,nodeKey:row.node_key??undefined,error:row.error??undefined,createdAt:row.created};}
 listTexts(projectId:string,lane:string){return (this.db.prepare("SELECT * FROM neowow_text_nodes ORDER BY created DESC,rowid DESC").all() as any[]).filter(row=>{const binding=JSON.parse(row.binding);return binding.projectId===projectId&&binding.lane===lane;}).map(row=>this.exposeText(row));}
 async writeText(raw:any,binding:TaskBinding){
  const request=z.object({sessionId:z.string().min(1).max(200),name:z.string().trim().min(1).max(100),content:z.string().min(1).max(10000).refine(value=>!!value.trim(),"请填写脚本正文")}).parse(raw);if(!binding.projectId||!binding.lane)throw new Error("文本节点需要绑定明确工程");
  const id=raw.operationId?z.string().uuid().parse(raw.operationId):randomUUID(),digest=createHash("sha256").update(JSON.stringify({request,projectId:binding.projectId,lane:binding.lane})).digest("hex"),original=this.db.prepare("SELECT * FROM neowow_text_nodes WHERE id=? OR digest=?").get(id,digest) as any;
  if(original){if(original.digest!==digest)throw Object.assign(new Error("同一文本操作的内容已变化，请重新建立操作"),{statusCode:409});return this.exposeText(original);}
  this.db.prepare("INSERT INTO neowow_text_nodes(id,digest,request,binding,status,created) VALUES(?,?,?,?,'writing',?)").run(id,digest,JSON.stringify(request),JSON.stringify(binding),new Date().toISOString());
  try{const result=await this.cli.createTextNode(request.sessionId,request.name,request.content,id);if(this.closed)throw new Error("工作台已关闭，请核对原文本节点");this.db.prepare("UPDATE neowow_text_nodes SET status='written',node_key=?,error=NULL WHERE id=?").run(z.string().uuid().parse(result.nodeKey),id);}catch(error){if(!this.closed)this.db.prepare("UPDATE neowow_text_nodes SET status='unknown',error=? WHERE id=?").run("文本写入结果待核对，请绑定原节点，不会自动重建",id);}
  if(this.closed)throw new Error("工作台已关闭，请重新查询文本记录");return this.exposeText(this.db.prepare("SELECT * FROM neowow_text_nodes WHERE id=?").get(id));
 }
 async recoverText(id:string,nodeKey:string,binding:TaskBinding){
  z.string().uuid().parse(id);z.string().uuid().parse(nodeKey);const row=this.db.prepare("SELECT * FROM neowow_text_nodes WHERE id=?").get(id) as any;if(!row)throw new Error("文本写入记录不存在");const owned=JSON.parse(row.binding),request=JSON.parse(row.request);if(owned.projectId!==binding.projectId||owned.lane!==binding.lane)throw new Error("原文本节点属于其他工程");if(row.node_key&&row.node_key!==nodeKey)throw new Error("该文本记录已绑定其他节点");
  const node=await this.cli.getTextNode(request.sessionId,nodeKey);if(node?.type!=="text"||node.data?.studioOperationId!==id||node.data?.result!==request.content)throw new Error("原节点类型、工程标识或正文不匹配，未绑定");if(this.closed)throw new Error("工作台已关闭，请重新查询文本记录");this.db.prepare("UPDATE neowow_text_nodes SET status='written',node_key=?,error=NULL WHERE id=?").run(nodeKey,id);return this.exposeText(this.db.prepare("SELECT * FROM neowow_text_nodes WHERE id=?").get(id));
 }
 async models(kind:string,language?:string,videoMode?:string){if(!["canvas","image","video","audio","text"].includes(kind))throw new Error("未知模型类型");return this.catalog?this.catalog(kind,language,videoMode):this.cli.listPublic(kind as any,language,videoMode);}
 async upload(file:string,authorization?:string){
  if(!registeredStudioAsset(file)&&!registeredStudioOutput(file))throw new Error("请先导入并登记本机参考素材");
  const result=await this.call("/v1/assets/upload","POST",{filePath:file},authorization);
  if(typeof result.url!=="string"||!result.url.startsWith("https://"))throw new Error("NeoWoW上传未返回有效HTTPS地址");return result;
 }
 list(projectId:string,lane:string){
  return (this.db.prepare("SELECT * FROM neowow_receipts ORDER BY created DESC,rowid DESC").all() as Row[]).filter(row=>{const b=JSON.parse(row.binding);return b.projectId===projectId&&b.lane===lane;}).map(row=>{
   const quote=JSON.parse(row.quote),request=JSON.parse(row.request),binding=JSON.parse(row.binding),job=row.job?JSON.parse(row.job):undefined;
   return {token:row.token,kind:row.kind,status:job?.status??row.status,taskId:job?.taskId,error:row.error,...binding,createdAt:row.created,files:row.files?JSON.parse(row.files):[],
    preview:{token:row.token,kind:row.kind,model:quote.modelId,modelName:quote.modelDisplayName,points:quote.estimatedPoints,balance:quote.upstreamAccountPoints,resolution:quote.resolution,duration:quote.durationSec,aspect:quote.aspectRatio,referenceSummary:quote.referenceSummary,sufficientBalance:quote.sufficientBalance,expiresAt:quote.expiresAtIso,warnings:quote.warnings,imageCount:request.imageCount,images:request.referenceImageUrls.length,videos:request.referenceVideoUrls?.length??0,audios:request.referenceAudioUrls.length,prompt:request.prompt}};
  });
 }
 private get(token:string){
  const row=this.db.prepare("SELECT * FROM neowow_receipts WHERE token=?").get(token) as Row|undefined;
  if(!row)throw Object.assign(new Error("NeoWoW报价或收据不存在"),{statusCode:404});return row;
 }
 async preview(raw:any,binding:TaskBinding,authorization?:string){
  if(!binding.projectId)throw new Error("请先选择本机工程");
  const kind=raw.kind;
  if(!["image","video","audio"].includes(kind))throw new Error("当前兼容生成支持图片、视频和配音；文本请使用LLM接口");
  if(raw.engine&&!["seed","seed-audio-1.0","minimax"].includes(raw.engine))throw new Error("配音引擎无效");
  const refs=(value:any,max:number)=>{if(value===undefined)return [];if(!Array.isArray(value)||value.length>max||value.some(item=>typeof item!=="string"||!/^https:\/\//.test(item)))throw new Error("参考素材需为HTTPS地址且不得超过平台上限");return [...new Set(value)] as string[];};
  const imageInputs=raw.images??[];
  if(!Array.isArray(imageInputs)||imageInputs.length>9||imageInputs.some(value=>typeof value!=="string"))throw new Error("参考图片需为地址列表且最多9张");
  const images:string[]=[],videos=refs(raw.videos,3),audios=refs(raw.audios,3);
  for(const value of [...new Set(imageInputs)] as string[]){
   if(/^https:\/\//.test(value)){images.push(value);continue;}
   const file=value.startsWith("/api/files/")||value.startsWith("/api/output/")?decodeURIComponent(value.replace(/^\/api\/(?:files|output)\//,"")):value;
   if(!/\.(png|jpe?g|webp)$/i.test(file))throw new Error("本机人物参考仅支持PNG、JPEG或WebP");
   const uploaded=await this.upload(file,authorization);images.push(uploaded.url);
  }
  if(raw.localReference){const uploaded=await this.upload(String(raw.localReference),authorization);images.unshift(uploaded.url);}
  if(images.length>9)throw new Error("参考图片最多9张");
  const request=BillingQuoteRequestSchema.parse({
   accountId:raw.accountId??"acc_demo_001",deviceFingerprint:raw.deviceFingerprint??"hw_local_studio",provider:"neowow",
   kind:kind==="video"?"video_i2v":kind==="audio"?"tts_clone":"image",modelId:raw.model??(kind==="image"?"gpt-image-2.6-flare":kind==="video"?"neo-video-2-0":"seed-audio-1.0"),
   prompt:raw.prompt,aspectRatio:raw.aspect??"9:16",resolution:kind==="image"?raw.size??"2K":raw.resolution??"720p",quality:raw.quality??"medium",
   durationSec:kind==="video"?Number(raw.duration??5):undefined,referenceImageUrls:images,referenceAudioUrls:audios,referenceVideoUrls:videos,
   videoMode:raw.videoMode??"universal",referenceDurationSec:raw.referenceSeconds===undefined?undefined:Number(raw.referenceSeconds),canvasSessionId:raw.sessionId,
   audioEngine:raw.engine==="seed"||raw.engine==="seed-audio-1.0"||!raw.engine?"seed":"minimax",
   imageCount:raw.imageCount??raw.count??1,transparentBackground:raw.transparent===true,imageOutputFormat:raw.outputFormat,imageComplexity:raw.complexity,
  });
  if(!request.canvasSessionId)throw new Error("请选择NeoWoW画布sessionId");
  if(!request.prompt.trim()||request.prompt.length>8000||request.prompt.trimStart().startsWith("--"))throw new Error("提示词为空、过长或格式无效");
  const quote=BillingQuoteResponseSchema.parse(await this.call("/v1/billing/quote","POST",request,authorization));
  if(quote.pricingSource!=="neowow_live_dry_run"||quote.upstreamAccountPoints===undefined)throw new Error("没有获得NeoWoW正式CLI真实报价及余额，停止生成");
  const token=randomUUID(),now=new Date().toISOString();
  this.db.prepare("INSERT INTO neowow_receipts(token,kind,request,quote,binding,status,created,updated) VALUES(?,?,?,?,?,'quoted',?,?)").run(token,kind,JSON.stringify(request),JSON.stringify(quote),JSON.stringify(binding),now,now);
  return {token,points:quote.estimatedPoints,balance:quote.upstreamAccountPoints,model:quote.modelId,modelName:quote.modelDisplayName,resolution:quote.resolution,duration:quote.durationSec,kind,imageCount:request.imageCount,images:images.length,videos:videos.length,audios:audios.length,aspect:quote.aspectRatio,referenceSummary:quote.referenceSummary,sufficientBalance:quote.sufficientBalance,expiresAt:quote.expiresAtIso,warnings:quote.warnings};
 }
 canRequote(token:string){const row=this.get(token);return !row.job&&["quoted","requote","superseded"].includes(row.status);}
 supersedeUnsubmitted(tokens:string[]){
  this.db.exec("BEGIN IMMEDIATE");try{for(const token of [...new Set(tokens)]){if(!this.canRequote(token))throw Object.assign(new Error("该报价已提交或提交状态待核对，请查询原任务，不可重新生成"),{statusCode:409});this.db.prepare("UPDATE neowow_receipts SET status='superseded',updated=? WHERE token=?").run(new Date().toISOString(),token);}this.db.exec("COMMIT");}catch(error){this.db.exec("ROLLBACK");throw error;}
 }
 async submit(token:string,confirmed:unknown,authorization?:string){
  if(confirmed!==true)throw new Error("请明确确认本次模型、规格和预估积分后再提交");
  const existing=this.inFlight.get(token);if(existing)return existing;
  const row=this.get(token);
  if(row.job){const job=JSON.parse(row.job);return {receiptId:token,taskId:job.taskId};}
  if(row.status!=="quoted")return this.status(token,authorization);
  const quote=JSON.parse(row.quote),request=JSON.parse(row.request);
  if(!Number.isFinite(Date.parse(quote.expiresAtIso))||Date.parse(quote.expiresAtIso)<Date.now())throw new Error("报价已过期，请重新试算并确认");
  const operation=(async()=>{
   // Compare-and-set before even refreshing the quote prevents concurrent submits.
   const claimed=this.db.prepare("UPDATE neowow_receipts SET status='dispatching',updated=? WHERE token=? AND status='quoted'").run(new Date().toISOString(),token);
   if(!claimed.changes)return this.status(token,authorization);
   try{
    let current=quote;
    if(row.kind==="video"){
     current=BillingQuoteResponseSchema.parse(await this.call("/v1/billing/quote","POST",request,authorization));
     if(current.pricingSource!=="neowow_live_dry_run"||current.estimatedPoints!==quote.estimatedPoints||current.modelId!==quote.modelId||current.resolution!==quote.resolution||current.durationSec!==quote.durationSec){
      this.db.prepare("UPDATE neowow_receipts SET status='requote',error=? WHERE token=?").run("报价或生成规格已变化，必须重新试算并确认",token);
      throw Object.assign(new Error("最新积分或规格已变化，请重新试算并确认"),{statusCode:409});
     }
    }
    if(!current.sufficientBalance)throw new Error("当前积分不足，未提交生成");
    // The refreshed quote ID must survive a lost dispatch response.
    this.db.prepare("UPDATE neowow_receipts SET quote=?,updated=? WHERE token=?").run(JSON.stringify(current),new Date().toISOString(),token);
    const job=await this.call("/v1/jobs/dispatch","POST",{accountId:request.accountId,quoteId:current.quoteId,userConfirmed:true,confirmedPoints:current.estimatedPoints,idempotencyKey:"compat_"+token},authorization);
    if(!job.taskId||!job.jobId)throw new Error("网关未返回完整任务收据，请查询原任务");
    if(this.closed)throw new Error("工作台已关闭，请查询原任务收据");
    this.db.prepare("UPDATE neowow_receipts SET status='submitted',quote=?,job=?,error=NULL,updated=? WHERE token=?").run(JSON.stringify(current),JSON.stringify(job),new Date().toISOString(),token);
    return {receiptId:token,taskId:job.taskId};
   }catch(error){
    if(!this.closed&&/PAID_NEOWOW_CALL_BLOCKED|PAID_POINT_LIMIT_EXCEEDED/.test((error as Error).message)){this.db.prepare("UPDATE neowow_receipts SET status='requote',error=?,updated=? WHERE token=?").run((error as Error).message.slice(0,1000),new Date().toISOString(),token);throw error;}
    if(!this.closed)this.db.prepare("UPDATE neowow_receipts SET status=CASE WHEN status='requote' THEN status ELSE 'unknown' END,error=?,updated=? WHERE token=?").run((error as Error).message.slice(0,1000),new Date().toISOString(),token);
    throw error;
   }finally{this.inFlight.delete(token);}
  })();this.inFlight.set(token,operation);return operation;
 }
 async recover(token:string,taskId:string,binding:TaskBinding,authorization?:string){
  const row=this.get(token),original=JSON.parse(row.binding),request=JSON.parse(row.request),quote=JSON.parse(row.quote);
  if(!binding.projectId||binding.projectId!==original.projectId||binding.lane!==original.lane)throw new Error("原画布收据属于其他工程或管线");
  if(!["unknown","dispatching","submitted"].includes(row.status))throw new Error("当前收据不需要绑定原任务");
  if(!/^[-A-Za-z0-9_.:]{1,200}$/.test(taskId)||taskId.startsWith("-"))throw new Error("原任务号格式无效");
  const known=row.job?JSON.parse(row.job):undefined;if(known&&known.taskId!==taskId)throw new Error("当前收据已绑定其他任务号");
  const job=await this.call("/v1/jobs/recover","POST",{accountId:request.accountId,deviceFingerprint:request.deviceFingerprint,quoteId:quote.quoteId,taskId},authorization);
  if(!job.jobId||job.taskId!==taskId||job.quoteId!==quote.quoteId||job.accountId!==request.accountId)throw new Error("找回的任务收据不匹配");
  this.db.prepare("UPDATE neowow_receipts SET job=?,status='submitted',error=NULL,updated=? WHERE token=?").run(JSON.stringify(job),new Date().toISOString(),token);
  return {receiptId:token,taskId:job.taskId,status:job.status};
 }
 async status(token:string,authorization?:string){
  const existing=this.statusInFlight.get(token);if(existing)return existing;
  const promise=this.readStatus(token,authorization).finally(()=>this.statusInFlight.delete(token));
  this.statusInFlight.set(token,promise);return promise;
 }
 private async readStatus(token:string,authorization?:string){
  const row=this.get(token),request=JSON.parse(row.request),binding=JSON.parse(row.binding);
  let job=row.job?JSON.parse(row.job):undefined;
  if(!job&&["unknown","dispatching","submitted"].includes(row.status)){
   const jobs=await this.call("/v1/account/"+encodeURIComponent(request.accountId)+"/jobs","GET",undefined,authorization);
   const quote=JSON.parse(row.quote);
   job=Array.isArray(jobs)?jobs.find(item=>item.quoteId===quote.quoteId):undefined;
   if(job)this.db.prepare("UPDATE neowow_receipts SET job=?,status='submitted',updated=? WHERE token=?").run(JSON.stringify(job),new Date().toISOString(),token);
  }
  if(!job)return {status:row.status==="quoted"?"AWAITING_CONFIRMATION":row.status==="requote"?"REQUOTE":row.status==="superseded"?"SUPERSEDED":"UNKNOWN",receiptId:token,error:row.error,recoverable:!["requote","superseded"].includes(row.status)};
  if(job.status!=="SUCCESS"&&job.status!=="FAILED")job=await this.call("/v1/jobs/"+encodeURIComponent(job.jobId)+"/poll","GET",undefined,authorization);
  this.db.prepare("UPDATE neowow_receipts SET job=?,updated=? WHERE token=?").run(JSON.stringify(job),new Date().toISOString(),token);
  const files=row.files?JSON.parse(row.files):[];
  if(job.status==="SUCCESS"){
   for(let index=0;index<(job.resultUrls??[]).length;index++){
    const saved=files.find((file:any)=>file.index===index);
    if(saved&&existsSync(saved.file)&&(!saved.originalFile||existsSync(saved.originalFile)))continue;
    if(saved)files.splice(files.indexOf(saved),1);
    const result=await this.call("/v1/jobs/"+encodeURIComponent(job.jobId)+"/download","POST",{index},authorization);
    if(result.kind&&result.kind!==row.kind)throw new Error("平台结果类型与生成类型不一致，未采用该结果");
    const local=result.file??result.filePath??result.localPath??result.localFile;
    if(typeof local!=="string")throw new Error("网关下载没有返回本机文件路径");
    registerStudioAsset(local);
    const media=row.kind==="audio"?{file:local,url:"/api/files/"+encodeURIComponent(local)}:await persistAssetCandidate(local,binding.lane??"commerce");files.push({...media,index});
    this.db.prepare("UPDATE neowow_receipts SET files=?,updated=? WHERE token=?").run(JSON.stringify(files),new Date().toISOString(),token);
   }
  }
  return {status:job.status,receiptId:token,taskId:job.taskId,model:job.modelId,...binding,urls:job.resultUrls??[],files,error:job.errorMessage};
 }
 close(){if(this.closed)return;this.closed=true;this.db.close();void this.closeGateway?.();}
}

