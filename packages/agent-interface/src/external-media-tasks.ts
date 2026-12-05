import type {ShotCondition} from "./shot-condition.js";
import {readFile,writeFile,rename,stat,mkdir} from "node:fs/promises";
import {persistAssetCandidate} from "./asset-candidates.js";
import {DatabaseSync} from "node:sqlite";
import {mkdirSync,existsSync} from "node:fs";
import path from "node:path";
import {randomUUID,createHash} from "node:crypto";
import {studioStateRoot} from "./studio-paths.js";
import {MediaProviderClient,ProviderHttpError,mediaConnection,mediaPlanDigest,type MediaPlan,type RemoteTask} from "./media-provider.js";
type Row={id:string;request_id:string;digest:string;provider:string;base_url:string;kind:"image"|"video";model:string;plan:string;binding:string;task_id:string|null;status:string;result:string|null;poll_url:string|null;result_url:string|null;error:string|null;created:string;updated:string;owner:number|null};
export type TaskBinding={projectId?:string;lane?:string;scriptId?:string;shotId?:string|number;purpose?:string;characterId?:string;connectionId?:string;shotCondition?:ShotCondition};
const stable=(v:any):string=>JSON.stringify(v,(_k,value)=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const active=["submitting","pending","processing","unknown"];
export class ExternalMediaTasks{
 private db:DatabaseSync;private closed=false;private polling=new Map<string,Promise<any>>();
 constructor(private directory=studioStateRoot()){
  mkdirSync(directory,{recursive:true});this.db=new DatabaseSync(path.join(directory,"external-media-tasks.sqlite"));
  this.db.exec("PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS media_tasks(id TEXT PRIMARY KEY,request_id TEXT UNIQUE NOT NULL,digest TEXT NOT NULL,provider TEXT NOT NULL,base_url TEXT NOT NULL,kind TEXT NOT NULL,model TEXT NOT NULL,plan TEXT NOT NULL,binding TEXT NOT NULL,task_id TEXT,status TEXT NOT NULL,result TEXT,poll_url TEXT,result_url TEXT,error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,owner INTEGER);CREATE UNIQUE INDEX IF NOT EXISTS provider_task_unique ON media_tasks(provider,base_url,task_id) WHERE task_id IS NOT NULL;");
  for(const row of this.db.prepare("SELECT * FROM media_tasks WHERE status='submitting'").all() as Row[]){
   let alive=false;try{if(row.owner){process.kill(row.owner,0);alive=true;}}catch{}
   if(!alive)this.db.prepare("UPDATE media_tasks SET status='unknown',error=?,owner=NULL,updated=? WHERE id=?").run("提交进程中断。请查询平台记录并绑定原任务号，不会自动重新生成。",new Date().toISOString(),row.id);
  }
 }
 private responseBase(id:string){return path.join(this.directory,"provider-responses",id);}
 private row(id:string){return this.db.prepare("SELECT * FROM media_tasks WHERE id=?").get(id) as Row|undefined;}
 private expose(row:Row){
  const result=row.result?JSON.parse(row.result):{},binding=JSON.parse(row.binding);
  return {id:row.id,rowId:row.id,requestId:row.request_id,provider:row.provider,baseUrl:row.base_url,kind:row.kind,model:row.model,modelId:row.model,taskId:row.task_id,status:row.status,...binding,
   ...result,resultUrls:result.resultUrls??[],imageUrls:row.kind==="image"?result.resultUrls??[]:undefined,videoUrls:row.kind==="video"?result.resultUrls??[]:undefined,error:row.error,createdAt:row.created,updatedAt:row.updated,recoverable:active.includes(row.status),savedResponse:existsSync(this.responseBase(row.id)+".submit.json")||existsSync(this.responseBase(row.id)+".poll.json")||existsSync(this.responseBase(row.id)+".result.json"),plan:JSON.parse(row.plan)};
 }
 findByRequestId(requestId:string){const row=this.db.prepare("SELECT * FROM media_tasks WHERE request_id=?").get(requestId) as Row|undefined;return row?this.expose(row):undefined;}
 get(id:string){const row=this.row(id);if(!row)throw Object.assign(new Error("生成任务不存在"),{statusCode:404});return this.expose(row);}
 list(projectId?:string,onlyActive=false,lane?:string){
  return (this.db.prepare("SELECT * FROM media_tasks ORDER BY created DESC,rowid DESC").all() as Row[]).filter(row=>{
   const b=JSON.parse(row.binding);return (!projectId||b.projectId===projectId)&&(!lane||b.lane===lane)&&(!onlyActive||active.includes(row.status));
  }).map(row=>this.expose(row));
 }
 private async recordResult(id:string,result:RemoteTask){
  if(this.closed)throw new Error("工作台已关闭，原平台任务可重新查询");
  if(!result.taskId&&result.status!=="completed")throw new ProviderHttpError("平台未返回任务号。保留操作记录，勿直接重发。",502);
  if(result.status==="completed"&&!result.resultUrls.length)throw new ProviderHttpError("平台未返回结果地址。保留原任务并继续查询。",502);
  const row=this.row(id)!;
  const resultUrls:string[]=[],files:any[]=[];
  for(const [index,source] of result.resultUrls.entries()){
   if(result.status!=="completed"){resultUrls.push(source);continue;}
   const savedFile=this.responseBase(id)+".asset-"+index+".json",sourceDigest=createHash("sha256").update(source).digest("hex");
   let media:any;
   try{const cached=JSON.parse(await readFile(savedFile,"utf8"));if(cached.sourceDigest===sourceDigest&&(await stat(cached.file)).size>0)media=cached;}catch{}
   if(!media){
    media=await persistAssetCandidate(source,JSON.parse(row.binding).lane??"commerce");
    const video=media.sourceFormat?["mp4","webm"].includes(media.sourceFormat):/\.(mp4|webm)$/i.test(media.file);
    if((row.kind==="video")!==video)throw new Error("平台返回的素材类型与本次生成不匹配，已保留原回执");
    await mkdir(path.dirname(savedFile),{recursive:true});
    const temporary=savedFile+"."+randomUUID()+".partial";await writeFile(temporary,JSON.stringify({...media,sourceDigest}));await rename(temporary,savedFile);
   }
   resultUrls.push(media.url);files.push({...media,index});
  }
  if(this.closed)throw new Error("工作台已关闭，已保存平台回执，重开后可恢复");
  for(const target of [result.pollUrl,result.resultUrl])if(target&&new URL(target).origin!==new URL(row.base_url).origin)throw new Error("平台任务查询地址来源不匹配");
  this.db.prepare("UPDATE media_tasks SET task_id=COALESCE(?,task_id),status=?,result=?,poll_url=COALESCE(?,poll_url),result_url=COALESCE(?,result_url),error=?,owner=NULL,updated=? WHERE id=?").run(result.taskId??null,result.status,JSON.stringify({resultUrls,files,seed:result.seed}),result.pollUrl??null,result.resultUrl??null,result.error??null,new Date().toISOString(),id);
  return this.get(id);
 }
 async submit(raw:any,kind:"image"|"video",binding:TaskBinding={},beforeSubmit?:()=>Promise<void>){
  if(raw.provider==="neowow")throw new Error("NeoWoW必须先通过正式CLI试算并确认积分，请使用NeoWoW预估与确认入口");
  if(typeof raw.connectionId==="string")binding={...binding,connectionId:raw.connectionId};
  const connection=mediaConnection(raw),client=new MediaProviderClient(connection);
  const requestId=typeof raw.requestId==="string"?raw.requestId:randomUUID();
  if(!/^[A-Za-z0-9_.:-]{1,200}$/.test(requestId))throw new Error("操作标识无效");
  const input={provider:connection.provider,baseUrl:connection.baseUrl,kind,model:raw.model,prompt:raw.prompt,mode:raw.mode,imageUrl:raw.imageUrl,lastImageUrl:raw.lastImageUrl,imageUrls:raw.imageUrls,referenceImageUrls:raw.referenceImageUrls,referenceVideoUrls:raw.referenceVideoUrls,referenceAudioUrls:raw.referenceAudioUrls,options:raw.options,binding};
  const digest=createHash("sha256").update(stable(input)).digest("hex");
  const previous=this.db.prepare("SELECT * FROM media_tasks WHERE request_id=?").get(requestId) as Row|undefined;
  if(previous){if(previous.digest!==digest)throw Object.assign(new Error("同一操作标识内容已变化，请为新生成创建新操作"),{statusCode:409});return this.expose(previous);}
  const prepared=await client.prepare(raw,kind);
  if(raw.expectedPlanDigest&&raw.expectedPlanDigest!==mediaPlanDigest(prepared))throw Object.assign(new Error("模型或实际提交参数已变化，请重新核对后确认"),{statusCode:409});
  if(beforeSubmit)await beforeSubmit();
  const plan:MediaPlan={...prepared,schemaDocument:undefined}; // schema provenance is retained, API keys are never stored.
  const id=randomUUID(),now=new Date().toISOString();
  const inserted=this.db.prepare("INSERT OR IGNORE INTO media_tasks(id,request_id,digest,provider,base_url,kind,model,plan,binding,status,created,updated,owner) VALUES(?,?,?,?,?,?,?,?,?,'submitting',?,?,?)")
   .run(id,requestId,digest,connection.provider,connection.baseUrl,kind,prepared.model,JSON.stringify(plan),JSON.stringify(binding),now,now,process.pid);
  if(!inserted.changes){
   const existing=this.db.prepare("SELECT * FROM media_tasks WHERE request_id=?").get(requestId) as Row;
   if(existing.digest!==digest)throw Object.assign(new Error("操作标识内容冲突"),{statusCode:409});
   return this.expose(existing);
  }
  try{
   const result=await client.submit(prepared,this.responseBase(id)+".submit.json");
   // Commit provider ID even if returned URLs/status later prove malformed.
   if(result.taskId&&!this.closed)this.db.prepare("UPDATE media_tasks SET task_id=?,poll_url=?,result_url=?,updated=? WHERE id=?").run(result.taskId,result.pollUrl??null,result.resultUrl??null,new Date().toISOString(),id);
   return await this.recordResult(id,result);
  }catch(error){
   const message=this.safeError(error,connection.apiKey);
   if(this.closed)throw new Error(message);
   this.db.prepare("UPDATE media_tasks SET status=?,error=?,owner=NULL,updated=? WHERE id=?").run(error instanceof ProviderHttpError&&error.definitive?"failed":"unknown",message,new Date().toISOString(),id);
   return this.get(id);
  }
 }
 private safeError(error:unknown,key:string){let value=error instanceof Error?error.message:String(error);if(key)value=value.split(key).join("[REDACTED]");return value.slice(0,1000);}
 async poll(raw:any){
  const connection=mediaConnection(raw);
  const row=raw.rowId?this.row(raw.rowId):this.db.prepare("SELECT * FROM media_tasks WHERE provider=? AND base_url=? AND task_id=?").get(connection.provider,connection.baseUrl,String(raw.taskId??"")) as Row|undefined;
  if(!row)throw Object.assign(new Error("任务尚未登记，请先恢复并绑定平台任务号"),{statusCode:404});
  if(row.provider!==connection.provider||row.base_url!==connection.baseUrl||raw.taskId&&row.task_id!==raw.taskId)throw new Error("任务平台或地址不匹配");
  const outputs=row.result?JSON.parse(row.result).resultUrls??[]:[];
  const missingLocal=row.status==="completed"&&outputs.some((url:string)=>/^\/api\/(files|output)\//.test(url)&&!existsSync(decodeURIComponent(url.replace(/^\/api\/(?:files|output)\//,""))));
  if(["completed","failed","cancelled"].includes(row.status)&&!missingLocal)return this.expose(row);
  if(row.status==="submitting"&&row.owner===process.pid)return this.expose(row);
  const existing=this.polling.get(row.id);if(existing)return existing;
  const operation=(async()=>{
   try{
    const client=new MediaProviderClient(connection);
    if(row.status==="unknown"||!row.task_id||missingLocal){
     for(const stage of ["result","poll","submit"]){
      const file=this.responseBase(row.id)+"."+stage+".json";if(!existsSync(file))continue;
      try{
       const receipt=JSON.parse(await readFile(file,"utf8")),result=client.parse(receipt,row.kind);
       if(connection.provider==="fal-ai"&&stage==="result"&&result.resultUrls.length)result.status="completed";
       if(result.status==="completed"&&result.resultUrls.length)return await this.recordResult(row.id,result);
       if(!row.task_id&&result.taskId)return await this.recordResult(row.id,result);
      }catch(error){if((error as Error).message.includes("工作台已关闭"))throw error;}
     }
    }
    if(!row.task_id)throw new Error("提交结果未知，请在平台查到原任务号后恢复；不会自动重新提交");
    return await this.recordResult(row.id,await client.poll({taskId:row.task_id,pollUrl:row.poll_url??undefined,resultUrl:row.result_url??undefined,kind:row.kind},this.responseBase(row.id)));
   }
   catch(error){
    if(this.closed)throw error;
    this.db.prepare("UPDATE media_tasks SET status='unknown',error=?,updated=? WHERE id=?").run(this.safeError(error,connection.apiKey),new Date().toISOString(),row.id);
    return this.get(row.id);
   }finally{this.polling.delete(row.id);}
  })();this.polling.set(row.id,operation);return operation;
 }
 attach(raw:any,binding:TaskBinding){
  const connection=mediaConnection(raw),taskId=String(raw.taskId??"");
  if(!taskId||taskId.length>500)throw new Error("请填写有效的平台任务号");
  let row=raw.rowId?this.row(raw.rowId):this.db.prepare("SELECT * FROM media_tasks WHERE provider=? AND base_url=? AND task_id=?").get(connection.provider,connection.baseUrl,taskId) as Row|undefined;
  if(row){
   if(row.provider!==connection.provider||row.base_url!==connection.baseUrl||row.task_id&&row.task_id!==taskId)throw new Error("原记录的平台或任务号不匹配");
   const old=JSON.parse(row.binding);
   if(old.projectId&&binding.projectId&&old.projectId!==binding.projectId||old.lane&&binding.lane&&old.lane!==binding.lane||old.scriptId&&binding.scriptId&&old.scriptId!==binding.scriptId||old.shotId&&binding.shotId&&old.shotId!==binding.shotId)throw new Error("原任务已绑定其他工程、脚本或镜头");
   for(const url of [raw.pollUrl,raw.resultUrl])if(url&&new URL(url).origin!==new URL(connection.baseUrl).origin)throw new Error("恢复地址必须属于原提交平台");
   this.db.prepare("UPDATE media_tasks SET binding=?,task_id=?,status=CASE WHEN status='unknown' OR status='submitting' THEN 'pending' ELSE status END,poll_url=COALESCE(?,poll_url),result_url=COALESCE(?,result_url),updated=? WHERE id=?").run(JSON.stringify({...old,...binding}),taskId,raw.pollUrl??null,raw.resultUrl??null,new Date().toISOString(),row.id);
   return this.get(row.id);
  }
  const id=randomUUID(),now=new Date().toISOString();
  for(const url of [raw.pollUrl,raw.resultUrl])if(url&&new URL(url).origin!==new URL(connection.baseUrl).origin)throw new Error("恢复地址必须属于原提交平台");
  this.db.prepare("INSERT INTO media_tasks(id,request_id,digest,provider,base_url,kind,model,plan,binding,task_id,status,poll_url,result_url,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,'pending',?,?,?,?)")
   .run(id,"recovered:"+id,"recovery",connection.provider,connection.baseUrl,raw.kind==="image"?"image":"video",String(raw.model??"recovered"),"{}",JSON.stringify(binding),taskId,raw.pollUrl??null,raw.resultUrl??null,now,now);
  return this.get(id);
 }
 bind(rowId:string,binding:TaskBinding){
  const row=this.row(rowId);if(!row)throw new Error("任务不存在");const old=JSON.parse(row.binding);
  for(const key of ["projectId","lane","scriptId","shotId"] as const)if(old[key]!==undefined&&binding[key]!==undefined&&old[key]!==binding[key])throw new Error("任务已绑定其他工程、脚本或镜头");
  this.db.prepare("UPDATE media_tasks SET binding=?,updated=? WHERE id=?").run(JSON.stringify({...old,...binding}),new Date().toISOString(),rowId);return this.get(rowId);
 }
 close(){
  if(this.closed)return;this.closed=true;
  this.db.prepare("UPDATE media_tasks SET status='unknown',owner=NULL,error=?,updated=? WHERE owner=? AND status='submitting'").run("软件关闭，提交结果待查询；不会自动重新生成",new Date().toISOString(),process.pid);
  this.db.close();
 }
}

