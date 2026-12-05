import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";
import {ProjectSnapshotSchema,type ProjectSnapshot,type ScenarioType} from "@platform/contracts";
import {StudioRecordStore} from "./project-store.js";
import {savedTimeline,shotEditKey} from "./project-timeline.js";
import {MediaProviderClient,mediaConnection,mediaPlanDigest,type MediaPlan} from "./media-provider.js";
import {ExternalMediaTasks} from "./external-media-tasks.js";
import {MediaProviderSettings} from "./media-provider-settings.js";
import {buildShotCondition,assertShotCondition,type ShotCondition} from "./shot-condition.js";
import {persistAssetCandidate} from "./asset-candidates.js";
type Lane=ScenarioType;
type Step={shotNumber:number;shotId:string;headline:string;narration:string;keyframe:string;keyframeHash:string;requestId:string;assetId:string;model:string;shape:string;preview:any;status:"waiting"|"submitting"|"pending"|"saved"|"done";nextPollAt?:number;raw?:any;condition?:ShotCondition;rowId?:string;taskId?:string;file?:string};
type Batch={id:string;projectId:string;lane:Lane;scriptId:string;connectionId:string;provider:string;baseUrl:string;model:string;mode:"pin"|"continue"|"reference"|"off";options:any;steps:Step[];status:"prepared"|"running"|"attention"|"cancelled"|"done";confirmed:boolean;specDigest:string;expectedHash:string;createdAt:string;updatedAt:string;error?:string;owner?:number;ownerSession?:string};
const activeManagers=new Set<string>();
const video=(file?:string)=>!!file&&/[.](mp4|webm|mov|m4v)$/i.test(file);
const hash=(value:any)=>createHash("sha256").update(JSON.stringify(value,(_key,item)=>item&&typeof item==="object"&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item)).digest("hex");
const projectKey=(lane:Lane,id:string)=>lane+"/"+encodeURIComponent(id);
const libraryKey=(lane:Lane,id:string,kind:string,value:string)=>lane+"/library/project-"+encodeURIComponent(id)+"/"+kind+"/"+encodeURIComponent(value);
function contentHash(snapshot:ProjectSnapshot,lane:Lane){return hash({timeline:savedTimeline(snapshot,lane),sku:snapshot.sku,topic:snapshot.topic,foreground:snapshot.foreground,background:snapshot.background,direction:snapshot.direction,style:snapshot.style,targetDurationSec:snapshot.targetDurationSec});}
function planView(plan:MediaPlan){function normalize(value:any,key=""):any{if(key==="prompt"||key==="text")return "<per-shot motion prompt>";if(typeof value==="string"&&/^(?:data:image\/|https?:\/\/)/.test(value))return "<frame asset>";if(Array.isArray(value))return value.map(item=>normalize(item));if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,normalize(item,key)]));return value;}return normalize({provider:plan.provider,model:plan.model,kind:plan.kind,mode:plan.mode,endpoint:plan.endpoint,input:plan.input});}
function noReferenceOverrides(options:any){if(JSON.stringify(options).length>65536)throw new Error("批次参数过长");for(const key of Object.keys(options))if(/(?:frame|reference)/i.test(key))throw new Error("逐镜批次会自动管理参考帧，请移除options."+key);for(const key of Object.keys(options.input??{}))if(/^(?:(?:first|last|start|end)[_-]?(?:frame|image)|image(?:s|_urls|_url)?$|reference_(?:image|video|audio)|content$)/i.test(key))throw new Error("逐镜批次会自动管理Input."+key);}
export class ShotGenerationBatches{
 private timer?:ReturnType<typeof setInterval>;private closed=false;private running?:Promise<void>;private readonly session=randomUUID();
 constructor(private records:StudioRecordStore,private ai:()=>ExternalMediaTasks,private settings:MediaProviderSettings,private intervalMs=1500){activeManagers.add(this.session);}
 private key(lane:Lane,id:string){return lane+"/library/dynamic-batches/"+id;}
 private row(lane:Lane,id:string){const row=this.records.get({lane,key:this.key(lane,id)});if(!row||row.deleted)throw new Error("逐镜批次不存在");return row;}
 private expose(batch:Batch){return {...batch,completed:batch.steps.filter(step=>step.status==="done").length,total:batch.steps.length,steps:batch.steps.map(({raw,shape,...step})=>step)};}
 get(lane:Lane,id:string){return this.expose(this.row(lane,id).value.value as Batch);}
 list(lane:Lane,projectId?:string){return this.records.list({lane,prefix:lane+"/library/dynamic-batches/"}).filter(row=>!row.deleted&&(!projectId||row.value.value.projectId===projectId)).map(row=>this.expose(row.value.value as Batch));}
 private save(batch:Batch,expectedVersion:number){return this.records.write({records:[{lane:batch.lane,key:this.key(batch.lane,batch.id),expectedVersion,value:{id:batch.id,name:"逐镜动态制作",value:{...batch,updatedAt:new Date().toISOString()}}}]})[0];}
 private patch(lane:Lane,id:string,change:(batch:Batch)=>Batch){const row=this.row(lane,id);return this.save(change(structuredClone(row.value.value)),row.version);}
 private project(batch:Pick<Batch,"projectId"|"lane"|"scriptId"|"expectedHash">){
  const row=this.records.get({lane:batch.lane,key:projectKey(batch.lane,batch.projectId)});if(!row||row.deleted)throw new Error("工程已移除，批次停止");const snapshot=ProjectSnapshotSchema.parse(row.value);
  const selected=this.records.get({lane:batch.lane,key:libraryKey(batch.lane,batch.projectId,"metadata","latest")})?.value?.value?.selectedScriptId??"current";
  if(selected!==batch.scriptId||contentHash(snapshot,batch.lane)!==batch.expectedHash)throw new Error("工程或脚本已修改，后续生成已停止；已生成的任务和候选仍保留");return {row,snapshot};
 }
 private candidates(lane:Lane,id:string){return this.records.list({lane,prefix:libraryKey(lane,id,"assets","")}).filter(row=>!row.deleted).map(row=>row.value.value);}
 async prepare(projectId:string,lane:Lane,raw:any){
  if(this.closed)throw new Error("批次服务已关闭");
  const input=z.object({connectionId:z.string().uuid(),model:z.string().min(1).max(300),mode:z.enum(["pin","continue","reference","off"]).default("pin"),options:z.record(z.unknown()).default({}),shotIds:z.array(z.string()).min(1).max(30).optional()}).parse(raw);noReferenceOverrides(input.options);
  const p=this.records.get({lane,key:projectKey(lane,projectId)});if(!p||p.deleted)throw new Error("工程不存在");const snapshot=ProjectSnapshotSchema.parse(p.value),timeline=savedTimeline(snapshot,lane);
  const selected=String(this.records.get({lane,key:libraryKey(lane,projectId,"metadata","latest")})?.value?.value?.selectedScriptId??"current");
  const selectedIds=input.shotIds??timeline.shots.filter(shot=>!shot.referenceCut?.locked&&!video(shot.visualAssetPath)).map(shot=>shot.shotId);if(new Set(selectedIds).size!==selectedIds.length||selectedIds.some(id=>!timeline.shots.some(shot=>shot.shotId===id)))throw new Error("分镜清单无效");
  if(!selectedIds.length||selectedIds.length>30)throw new Error("请选择1至30个需要生成动态的镜头；已有动态默认跳过");
  if(this.list(lane,projectId).some(item=>["running","attention"].includes(item.status)))throw new Error("本工程已有进行中或待恢复批次，请先处理原批次");
  if(this.ai().list(projectId,true,lane).some(task=>selectedIds.includes(String(task.shotId))))throw new Error("所选镜头已有未完成任务，请先查询原任务，避免重复生成");
  const credentials=await this.settings.resolve({connectionId:input.connectionId}),connection=mediaConnection(credentials),client=new MediaProviderClient(connection),steps:Step[]=[];
  for(let index=0;index<timeline.shots.length;index++){
   const shot=timeline.shots[index];if(!selectedIds.includes(shot.shotId))continue;
   if(shot.referenceCut?.locked)throw new Error("锁定镜头不能加入自动生成");
   if(input.mode!=="off"&&index>0&&!video(timeline.shots[index-1].visualAssetPath)&&!selectedIds.includes(timeline.shots[index-1].shotId))throw new Error("接缝的前镜尚未完成动态，请一并选择前镜或关闭接缝");
   const keyframe=await buildShotCondition(snapshot,lane,selected,{shotId:shot.shotId,mode:"off"},this.candidates(lane,projectId));
   const planned=await client.prepare({model:input.model,prompt:keyframe.prompt,mode:"image-to-video",imageUrl:input.mode==="reference"?undefined:keyframe.keyframe,referenceImageUrls:input.mode==="reference"?(index>0?[keyframe.keyframe,keyframe.keyframe]:[keyframe.keyframe]):undefined,lastImageUrl:input.mode==="pin"&&index>0?keyframe.keyframe:undefined,options:input.options},"video");
   steps.push({shotNumber:index+1,shotId:shot.shotId,headline:shot.headline,narration:shot.narration,keyframe:keyframe.keyframe,keyframeHash:keyframe.keyframeHash,requestId:randomUUID(),assetId:randomUUID(),model:planned.model,shape:hash(planView(planned)),preview:planView(planned),status:"waiting"});
  }
  const id=randomUUID(),now=new Date().toISOString(),batch:Batch={id,projectId,lane,scriptId:selected,connectionId:input.connectionId,provider:connection.provider,baseUrl:connection.baseUrl,model:input.model,mode:input.mode,options:input.options,steps,status:"prepared",confirmed:false,specDigest:"",expectedHash:contentHash(snapshot,lane),createdAt:now,updatedAt:now};
  batch.specDigest=hash({id,projectId,lane,scriptId:selected,connectionId:batch.connectionId,provider:batch.provider,baseUrl:batch.baseUrl,mode:batch.mode,options:batch.options,source:batch.expectedHash,steps:steps.map(step=>({shotId:step.shotId,keyframeHash:step.keyframeHash,model:step.model,shape:step.shape}))});
  this.project(batch);this.save(batch,0);return this.expose(batch);
 }
 confirm(lane:Lane,id:string,raw:any){const row=this.row(lane,id),batch=row.value.value as Batch;if(batch.status!=="prepared")return this.expose(batch);if(raw.confirmed!==true||raw.specDigest!==batch.specDigest||raw.count!==batch.steps.length)throw new Error("请核对本批次模型、参数与镜头数量后明确确认");this.project(batch);const lockKey=lane+"/library/dynamic-batch-locks/"+encodeURIComponent(batch.projectId),lock=this.records.get({lane,key:lockKey});if(lock&&!lock.deleted&&lock.value.value.batchId!==id){const other=this.row(lane,lock.value.value.batchId).value.value as Batch;if(["running","attention"].includes(other.status))throw new Error("本工程已有进行中的逐镜批次");}
this.records.write({records:[{lane,key:this.key(lane,id),expectedVersion:row.version,value:{id,name:"逐镜动态制作",value:{...batch,status:"running",confirmed:true,error:undefined}}},{lane,key:lockKey,expectedVersion:lock?.version??0,value:{id:batch.projectId,name:"逐镜制作锁",value:{batchId:id}}}]});void this.runOnce();return this.get(lane,id);}
 cancel(lane:Lane,id:string){this.patch(lane,id,batch=>["done","cancelled"].includes(batch.status)?batch:{...batch,status:"cancelled",error:"已停止剩余镜头；已提交的原任务仍保留"});return this.get(lane,id);}
 async resume(lane:Lane,id:string){const batch=this.row(lane,id).value.value as Batch;if(batch.status!=="attention")return this.expose(batch);this.project(batch);const step=batch.steps.find(step=>step.status!=="done"),task=step?this.ai().findByRequestId(step.requestId):undefined;if(task?.status==="unknown"){if(!task.taskId&&!task.savedResponse)throw new Error("请先在镜头任务中绑定原平台任务号");const credentials=await this.connection(batch);const result=await this.ai().poll({...credentials,rowId:task.id});if(result.status==="unknown")throw new Error(result.error??"原任务仍待核对");}else if(task&&["failed","cancelled"].includes(task.status))throw new Error("原镜头已失败，请新建计划明确重跑该镜头");this.patch(lane,id,current=>({...current,status:"running",error:undefined,owner:undefined}));void this.runOnce();return this.get(lane,id);}
 private async connection(batch:Batch){const credentials=await this.settings.resolve({connectionId:batch.connectionId});if(credentials.provider!==batch.provider||credentials.baseUrl!==batch.baseUrl)throw new Error("原批次的平台连接已变化，请重新核对计划");return credentials;}
 start(){if(this.closed||this.timer||this.intervalMs<=0)return;this.timer=setInterval(()=>{void this.runOnce().catch(()=>{});},this.intervalMs);this.timer.unref();void this.runOnce();}
 runOnce(){if(this.closed)return Promise.resolve();if(this.running)return this.running;const work=this.check().finally(()=>{this.running=undefined;});this.running=work;return work;}
 private async check(){for(const lane of ["commerce","topic"] as const){if(this.closed)return;for(const batch of this.list(lane).filter(batch=>batch.status==="running"&&batch.confirmed)){
   if(this.closed)return;let claimed:Batch;
   try{const row=this.row(lane,batch.id),current=row.value.value as Batch;if(current.owner===process.pid&&current.ownerSession&&current.ownerSession!==this.session&&activeManagers.has(current.ownerSession))continue;if(current.owner&&current.owner!==process.pid){let alive=false;try{process.kill(current.owner,0);alive=true;}catch{}if(alive)continue;}claimed={...current,owner:process.pid,ownerSession:this.session};this.save(claimed,row.version);}catch{continue;}
   try{await this.step(claimed);}catch(error){if(!this.closed)this.patch(lane,batch.id,current=>current.status==="cancelled"?current:{...current,status:"attention",error:(error as Error).message.slice(0,1000)});}return;
  }}}
 private async stillRunning(batch:Batch,condition?:ShotCondition){if(this.closed)throw new Error("批次服务已关闭");const current=this.row(batch.lane,batch.id).value.value as Batch;if(current.status!=="running"||(current.owner!==process.pid||current.ownerSession!==this.session))throw new Error("批次已停止");const project=this.project(current);if(condition)await assertShotCondition(condition,project.snapshot,batch.lane,batch.scriptId,condition.shotId);return {batch:current,...project};}
 private async step(batch:Batch){
  const index=batch.steps.findIndex(step=>step.status!=="done");if(index<0){this.patch(batch.lane,batch.id,current=>({...current,status:"done",owner:undefined}));return;}
  let step=batch.steps[index];await this.stillRunning(batch);const existing=this.ai().findByRequestId(step.requestId);if(existing&&["pending","processing"].includes(existing.status)&&(step.nextPollAt??0)>Date.now())return;const credentials=await this.connection(batch),client=new MediaProviderClient(mediaConnection(credentials));let task=this.ai().findByRequestId(step.requestId);
  if(!task){
   if(!step.raw){const {snapshot}=await this.stillRunning(batch);const condition=await buildShotCondition(snapshot,batch.lane,batch.scriptId,{shotId:step.shotId,keyframe:step.keyframe,mode:batch.mode},this.candidates(batch.lane,batch.projectId));if(condition.keyframeHash!==step.keyframeHash)throw new Error("已确认关键帧的文件发生变化，请重新核对计划");
    const raw={connectionId:batch.connectionId,model:step.model,prompt:condition.prompt,mode:"image-to-video",imageUrl:condition.referenceImages?undefined:condition.firstFrame,lastImageUrl:condition.referenceImages?undefined:condition.lastFrame,referenceImageUrls:condition.referenceImages,options:batch.options,requestId:step.requestId};
    const plan=await client.prepare(raw,"video");if(hash(planView(plan))!==step.shape)throw new Error("模型协议或生成参数已变化，请重新核对计划");step={...step,raw:{...raw,expectedPlanDigest:mediaPlanDigest(plan)},condition,status:"submitting"};this.patch(batch.lane,batch.id,current=>({...current,steps:current.steps.map((item,i)=>i===index?step:item)}));
   }
   await this.stillRunning(batch,step.condition);
   task=await this.ai().submit({...step.raw,...credentials},"video",{projectId:batch.projectId,lane:batch.lane,scriptId:batch.scriptId,shotId:step.shotId,purpose:"dynamic-batch",shotCondition:step.condition},async()=>{await this.stillRunning(batch,step.condition);});
  }
  if(this.closed)return;this.patch(batch.lane,batch.id,current=>({...current,steps:current.steps.map((item,i)=>i===index?{...item,rowId:task.id,taskId:task.taskId,status:task.status==="completed"?item.status:"pending"}:item)}));
  if(task.status==="unknown")throw new Error("本镜提交或查询结果未知；已停止后续生成，请恢复原任务");
  if(["failed","cancelled"].includes(task.status))throw new Error(task.error??"本镜生成失败，后续镜头已停止");
  if(task.status!=="completed"){task=await this.ai().poll({...credentials,rowId:task.id});if(task.status==="unknown")throw new Error(task.error??"原任务状态未知");if(task.status!=="completed"){this.patch(batch.lane,batch.id,current=>({...current,steps:current.steps.map((item,i)=>i===index?{...item,nextPollAt:Date.now()+10000}:item)}));return;}}
  const media=task.files?.[0]??await persistAssetCandidate(task.resultUrls[0],batch.lane);if(!video(media.file))throw new Error("平台结果不是可读取的动态视频");
  const asset={id:step.assetId,projectId:batch.projectId,scriptId:batch.scriptId,shotId:step.shotNumber,timelineShotId:step.shotId,type:"ai_generated",status:"done",selected:false,filePath:media.url,localFile:media.file,sourceUrl:task.resultUrls[0],provider:batch.provider,model:step.model,providerTaskId:task.id+":0",generationPlan:{...task.plan,condition:step.condition},lastFrameUrl:media.lastFrameUrl,width:media.width,height:media.height,duration:media.duration,createdAt:new Date().toISOString()};
  if(this.closed)return;
  const assetKey=libraryKey(batch.lane,batch.projectId,"assets",step.assetId);if(!this.records.get({lane:batch.lane,key:assetKey}))this.records.write({records:[{lane:batch.lane,key:assetKey,expectedVersion:0,value:{id:step.assetId,name:"逐镜动态候选",value:asset}}]});
  this.patch(batch.lane,batch.id,current=>({...current,steps:current.steps.map((item,i)=>i===index?{...item,status:"saved",file:media.file}:item)}));
  const active=await this.stillRunning(batch),source=active.snapshot,timeline=savedTimeline(source,batch.lane),shot=timeline.shots.find(item=>item.shotId===step.shotId)!;
  const edits={...source.edits},key=shotEditKey(batch.lane,timeline,shot.shotId,Boolean(source.timelineOverride));edits[key]={...edits[key],visualAssetPath:media.file};const next={...source,edits};
  const row=this.row(batch.lane,batch.id),latest=row.value.value as Batch;if(latest.status!=="running")return;
  const updated={...latest,expectedHash:contentHash(next,batch.lane),steps:latest.steps.map((item,i)=>i===index?{...item,status:"done" as const,file:media.file}:item),error:undefined,updatedAt:new Date().toISOString()};
  const rows:any[]=[{lane:batch.lane,key:this.key(batch.lane,batch.id),expectedVersion:row.version,value:{id:batch.id,name:"逐镜动态制作",value:updated}},{lane:batch.lane,key:projectKey(batch.lane,batch.projectId),expectedVersion:active.row.version,value:next}];
  const workspace=this.records.get({lane:batch.lane,key:batch.lane});if(workspace&&!workspace.deleted&&(workspace.value.sku?.skuId??workspace.value.topic?.projectId)===batch.projectId)rows.push({lane:batch.lane,key:batch.lane,expectedVersion:workspace.version,value:next});
  this.records.write({records:rows});
 }
 close(){this.closed=true;activeManagers.delete(this.session);if(this.timer)clearInterval(this.timer);this.timer=undefined;}
}
