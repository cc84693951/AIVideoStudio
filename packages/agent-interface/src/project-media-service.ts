import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const execute=promisify(execFile);
import {existsSync} from "node:fs";
import path from "node:path";
import type {ScenarioType} from "@platform/contracts";
import {StudioRecordStore} from "./project-store.js";
import {LocalTaskQueue} from "./local-task-queue.js";
import {transcribeLocalMedia} from "./transcribe-local.js";
import {compileTranscriptPlan,type TranscriptDocument} from "./transcript-plan.js";
import {renderTranscriptEdit} from "./transcript-render.js";
import {exportTranscriptTimeline} from "./transcript-timeline.js";
import {registerStudioAsset} from "./output-registry.js";
type Owner={id:string;lane:ScenarioType};
export class ProjectMediaService{
 readonly queue:LocalTaskQueue;
 constructor(private records:StudioRecordStore,executor?:ConstructorParameters<typeof LocalTaskQueue>[0]){
  this.queue=new LocalTaskQueue(executor??(async(kind,input,signal)=>kind==="transcript"?transcribeLocalMedia({file:input.file},signal):renderTranscriptEdit(input,signal)));
 }
 private key(p:Owner,kind:string,id:string){return p.lane+"/library/media-project-"+encodeURIComponent(p.id)+"/"+kind+"/"+encodeURIComponent(id);}
 private get(p:Owner,kind:string,id:string){return this.records.get({lane:p.lane,key:this.key(p,kind,id)})?.value?.value;}
 private put(p:Owner,kind:string,value:any){
  const key=this.key(p,kind,value.id),row=this.records.get({lane:p.lane,key});
  this.records.write({records:[{lane:p.lane,key,expectedVersion:row?.version??0,value:{id:value.id,name:value.originalName??value.label??kind,value}}]});
  return value;
 }
 private list(p:Owner,kind:string){return this.records.list({lane:p.lane,prefix:this.key(p,kind,"")}).filter(row=>!row.deleted).map(row=>row.value.value);}
 addSource(p:Owner,source:any){return this.put(p,"sources",source);}
 private reconcile(p:Owner,source:any){
  if(source.status==="transcribing"&&source.taskId){
   const task=this.queue.get(source.taskId);
   if(task?.status==="succeeded"){
    const result=task.result;
    const document:TranscriptDocument={version:1,text:result.text,duration:result.duration,language:result.language??"zh",model:result.model??"unknown",device:result.device??"cpu",
     words:result.words.map((word:any,index:number)=>({id:"w-"+createHash("sha256").update(source.id+":"+index+":"+word.startSec+":"+word.endSec).digest("hex").slice(0,20),text:word.word,start:word.startSec,end:word.endSec})),
     segments:result.captions.map((cue:any,index:number)=>({id:"segment-"+index,text:cue.text,start:cue.startSec,end:cue.endSec})),silenceRanges:result.silenceRanges??[],createdAt:new Date().toISOString()};
    registerStudioAsset(result.voiceFile);
    source=this.put(p,"sources",{...source,status:"ready",error:undefined,transcript:document,voiceFile:result.voiceFile,subtitleFile:result.subtitleFile,updatedAt:new Date().toISOString()});
   }else if(task&&["failed","interrupted","canceled"].includes(task.status))source=this.put(p,"sources",{...source,status:"failed",error:task.error??"转写已取消",updatedAt:new Date().toISOString()});
  }
  return source;
 }
 source(p:Owner,id:string){const source=this.get(p,"sources",id);if(!source)throw Object.assign(new Error("素材不存在"),{statusCode:404});return this.reconcile(p,source);}
 private edits(p:Owner,sourceId:string){
  return this.list(p,"edits").filter(edit=>edit.sourceId===sourceId).map(edit=>{
   const task=edit.taskId?this.queue.get(edit.taskId):undefined;
   return {...edit,status:({pending:"queued",running:"rendering",succeeded:"done"} as Record<string,string>)[task?.status??""]??task?.status??"interrupted",progress:task?.status==="succeeded"?100:0,error:task?.error,result:task?.result,
    composition:task?.result?{id:edit.id,status:"done",outputPath:task.result.file,outputUrl:task.result.videoUrl,downloadUrl:task.result.videoUrl}:null};
  }).sort((a,b)=>b.revision-a.revision);
 }
 listSources(p:Owner){
  return {sources:this.list(p,"sources").map(source=>this.reconcile(p,source)).map(source=>({...source,transcript:undefined,filePath:undefined,
   edits:this.edits(p,source.id),url:source.url})).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
 }
 transcribe(p:Owner,id:string,body:any){
  const source=this.source(p,id);
  if(body.action!==undefined&&!["cancel","retry"].includes(body.action))throw new Error("转写操作无效");
  if(body.action==="cancel"){
   if(!source.taskId)throw new Error("没有可取消的转写任务");
   const task=this.queue.action(source.taskId,"cancel");this.put(p,"sources",{...source,status:"failed",error:"转写已取消，已完成分块会保留",updatedAt:new Date().toISOString()});
   return {taskId:task.id,status:task.status,sourceId:id};
  }
  const previous=source.taskId?this.queue.get(source.taskId):undefined;
  if(previous&&["failed","interrupted","canceled"].includes(previous.status)&&!body.force){
   const task=this.queue.action(previous.id,"retry");this.put(p,"sources",{...source,status:"transcribing",error:undefined,updatedAt:new Date().toISOString()});
   return {taskId:task.id,status:"transcribing",sourceId:id,resumed:true};
  }
  if(source.status==="transcribing"||source.status==="ready"&&!body.force)return {source:{...source,transcript:undefined},taskId:source.taskId,status:source.status};
  if(!source.hasAudio)throw Object.assign(new Error("素材没有音轨"),{statusCode:422});
  const task=this.queue.enqueue("transcript",{file:source.filePath},body.operationId??randomUUID());
  this.put(p,"sources",{...source,status:"transcribing",error:undefined,taskId:task.id,updatedAt:new Date().toISOString()});
  return {taskId:task.id,status:"transcribing",sourceId:source.id};
 }
 inspect(p:Owner,id:string,url:URL){
  const source=this.source(p,id),edits=this.edits(p,id),latest=edits[0];
  const offset=Math.max(0,Math.min(100000,Number(url.searchParams.get("offset"))||0)),limit=Math.max(1,Math.min(2000,Number(url.searchParams.get("limit"))||500));
  const document=source.transcript as TranscriptDocument|undefined;
  return {source:{...source,filePath:undefined,transcript:undefined},transcript:document?{...document,text:undefined,segments:undefined,words:document.words.slice(offset,offset+limit),wordOffset:offset,wordLimit:limit,totalWords:document.words.length,hasMore:offset+limit<document.words.length}:null,
   latestRevision:latest?.revision??0,latestPlan:latest?.plan??compileTranscriptPlan(document??{duration:source.duration/1000,words:[],silenceRanges:[]} as any,{}).plan,latestEdit:latest??null};
 }
 private proposal(p:Owner,id:string,body:any){
  const source=this.source(p,id),document=source.transcript as TranscriptDocument;
  if(source.status!=="ready"||!document)throw Object.assign(new Error("请先完成本地转写"),{statusCode:409});
  const latest=this.edits(p,id)[0],baseRevision=Number(body.baseRevision??0);
  if(!Number.isInteger(baseRevision)||baseRevision<0)throw new Error("基础版本无效");
  const compiled=compileTranscriptPlan(document,body.plan??latest?.plan??{},source.frameRate);
  return {source,document,compiled,proposal:{operationId:body.operationId??randomUUID(),baseRevision,latestRevision:latest?.revision??0,conflict:baseRevision!==(latest?.revision??0),plan:compiled.plan,keepRanges:compiled.keepRanges,summary:compiled.summary}};
 }
 edit(p:Owner,id:string,body:any){
  if(body.action==="cancel"||body.action==="retry"){
   const existing=this.edits(p,id).find(edit=>edit.id===body.editId);
   if(!existing)throw new Error("剪辑版本不存在");
   if(body.action==="retry"&&!existing.taskId){
    const source=this.source(p,id),task=this.queue.enqueue("media-edit",{file:source.filePath,document:source.transcript,plan:existing.plan,fps:source.frameRate},id+":"+existing.operationId);
    this.put(p,"edits",{...existing,taskId:task.id});
   }else this.queue.action(existing.taskId,body.action);
   return {edit:this.edits(p,id).find(edit=>edit.id===body.editId)};
  }
  const digest=createHash("sha256").update(JSON.stringify({baseRevision:body.baseRevision??0,plan:body.plan??null})).digest("hex");
  const existing=body.operationId?this.edits(p,id).find(edit=>edit.operationId===body.operationId):undefined;
  if(existing){
   if(existing.requestHash!==digest)throw Object.assign(new Error("同一操作标识的剪辑内容已变化"),{statusCode:409});
   return {idempotent:true,edit:existing,compositionId:existing.id,status:existing.status};
  }
  const {source,document,compiled,proposal}=this.proposal(p,id,body);
  if(body.action==="preview")return {proposal};
  if(proposal.conflict)throw Object.assign(new Error("剪辑版本已变化，请重新预演"),{statusCode:409,proposal});
  if(compiled.summary.outputDuration<.5)throw Object.assign(new Error("保留内容不足0.5秒"),{statusCode:422});
  if(this.edits(p,id).some(edit=>["queued","rendering"].includes(edit.status)))throw Object.assign(new Error("已有剪辑任务正在输出"),{statusCode:409});
  const edit={id:randomUUID(),projectId:p.id,sourceId:id,revision:proposal.latestRevision+1,baseRevision:proposal.baseRevision,operationId:proposal.operationId,actor:body.actor??"human",label:body.label??"文字剪辑",plan:proposal.plan,summary:proposal.summary,createdAt:new Date().toISOString(),requestHash:digest};
  this.put(p,"edits",edit);
  const task=this.queue.enqueue("media-edit",{file:source.filePath,document,plan:proposal.plan,fps:source.frameRate},id+":"+proposal.operationId);
  this.put(p,"edits",{...edit,taskId:task.id});
  return {proposal,edit:this.edits(p,id).find(item=>item.id===edit.id),compositionId:edit.id,status:"queued"};
 }
 timeline(p:Owner,id:string,body:any){
  const source=this.source(p,id);if(!source.transcript)throw Object.assign(new Error("请先完成转写"),{statusCode:409});
  return exportTranscriptTimeline({format:body.format??"otio",title:source.originalName,sourceName:source.originalName,file:source.filePath,document:source.transcript,plan:body.plan??{},fps:source.frameRate,hasAudio:source.hasAudio,revision:body.revision});
 }
 clips(p:Owner,id:string,url:URL){
  const source=this.source(p,id),document=source.transcript as TranscriptDocument;
  if(!document)throw Object.assign(new Error("请先完成本地转写"),{statusCode:409});
  const query=url.searchParams.get("query")??"",targetSeconds=Number(url.searchParams.get("targetSeconds")??30),limit=Number(url.searchParams.get("limit")??6);
  if(query.length>160||targetSeconds<5||targetSeconds>120||!Number.isFinite(targetSeconds)||!Number.isInteger(limit)||limit<1||limit>12)throw new Error("关键词最多160字，时长5–120秒，候选1–12条");
  const segments=document.segments.filter(segment=>!query||segment.text.toLowerCase().includes(query.toLowerCase()));
  const candidates=segments.slice(0,limit).map((segment,index)=>{const start=segment.start,end=Math.min(document.duration,start+targetSeconds);return {id:"clip-"+index,label:segment.text.slice(0,80),start,end,duration:end-start,plan:compileTranscriptPlan(document,{sourceRange:{start,end}}).plan};});
  return {projectId:p.id,mediaId:id,latestRevision:this.edits(p,id)[0]?.revision??0,candidates,clips:candidates};
 }
 async audio(p:Owner,id:string){
  const source=this.source(p,id);if(!source.hasAudio)throw new Error("素材没有音轨");
  if(source.voiceFile&&existsSync(source.voiceFile))return {file:source.voiceFile,type:"audio/wav"};
  const file=path.join(path.dirname(source.filePath),"audio-preview.mp3");
  if(!existsSync(file))await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",source.filePath,"-vn","-ac","1","-ar","24000","-c:a","libmp3lame","-b:a","96k",file],{windowsHide:true,timeout:600000});
  registerStudioAsset(file);return {file,type:"audio/mpeg"};
 }
 batch(p:Owner,id:string,body:any){
  if(!["preview","apply"].includes(body.action)||typeof body.batchId!=="string"||!/^[a-zA-Z0-9-]{8,64}$/.test(body.batchId)||!Array.isArray(body.items)||!body.items.length||body.items.length>12)throw new Error("批次需要1–12条命名片段及有效批次标识");
  const requestHash=createHash("sha256").update(JSON.stringify({baseRevision:body.baseRevision,items:body.items})).digest("hex");
  const existing=this.get(p,"batches",body.batchId);
  if(existing){
   if(existing.requestHash!==requestHash)throw Object.assign(new Error("相同批次的剪辑内容已变化"),{statusCode:409});
   return {idempotent:true,batchId:body.batchId,edits:this.edits(p,id).filter(edit=>edit.batchId===body.batchId)};
  }
  const items=body.items.map((item:any,index:number)=>{
   if(typeof item.label!=="string"||!item.label.trim()||item.label.length>80||!item.plan)throw new Error("每个片段需要名称和剪辑计划");
   return {label:item.label, ...this.proposal(p,id,{plan:item.plan,baseRevision:body.baseRevision,operationId:body.batchId+":"+index})};
  });
  if(body.action==="preview")return {batchId:body.batchId,items:items.map((item:any)=>({label:item.label,proposal:item.proposal}))};
  if(items.some((item:any)=>item.proposal.conflict)||this.edits(p,id).some(edit=>["queued","rendering"].includes(edit.status)))throw Object.assign(new Error("版本已变化或已有输出任务"),{statusCode:409});
  if(items.some((item:any)=>item.compiled.summary.outputDuration<.5))throw Object.assign(new Error("片段不足0.5秒"),{statusCode:422});
  const edits=items.map((item:any,index:number)=>({id:randomUUID(),sourceId:id,projectId:p.id,revision:item.proposal.latestRevision+index+1,baseRevision:body.baseRevision,operationId:item.proposal.operationId,actor:"human",batchId:body.batchId,label:item.label,plan:item.proposal.plan,summary:item.proposal.summary,createdAt:new Date().toISOString()}));
  // Freeze all batch rows in one record-store transaction before any work starts.
  const values=[{id:body.batchId,kind:"batches",value:{id:body.batchId,sourceId:id,requestHash}},...edits.map((edit:any)=>({id:edit.id,kind:"edits",value:edit}))];
  this.records.write({records:values.map(item=>({lane:p.lane,key:this.key(p,item.kind,item.id),expectedVersion:0,value:{id:item.id,name:item.kind,value:item.value}}))});
  for(const [index,edit] of edits.entries()){
   const item=items[index],task=this.queue.enqueue("media-edit",{file:item.source.filePath,document:item.document,plan:edit.plan,fps:item.source.frameRate},id+":"+edit.operationId);
   this.put(p,"edits",{...edit,taskId:task.id});
  }
  return {batchId:body.batchId,edits:this.edits(p,id).filter(edit=>edit.batchId===body.batchId)};
 }
 close(){this.queue.close();}
}

