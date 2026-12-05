import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import {characterRows,characterSheetPrompt} from "./characters-api.js";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createHash,randomUUID} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {createCanvas,loadImage} from "@napi-rs/canvas";
import {z} from "zod";
import {visualModeGuidance,visualPrompt,PresenterSchema,PRESENTERS,STYLE_RECIPES,ProjectSnapshotSchema,type ProjectSnapshot,type ScenarioType,type TimelineSpec} from "@platform/contracts";
import {createNarration} from "../../core-renderer/src/timeline-mp4.js";
import {StudioRecordStore} from "./project-store.js";
import {NeowowCompatibility} from "./neowow-compatibility.js";
import {savedTimeline,shotEditKey} from "./project-timeline.js";
import {persistAssetCandidate} from "./asset-candidates.js";
import {persistPictureSource} from "./media-ingest.js";
import {registeredStudioAsset,registeredStudioOutput,registerStudioAsset} from "./output-registry.js";
import {studioStateRoot} from "./studio-paths.js";
const execute=promisify(execFile);
const checksum=(bytes:Uint8Array|string)=>createHash("sha256").update(bytes).digest("hex");
function referenceFile(value:string){if(/^\/api\/(?:files|output)\//.test(value))return decodeURIComponent(value.replace(/^\/api\/(?:files|output)\//,""));if(/^http:\/\/(?:127[.]0[.]0[.]1|localhost):\d{1,5}\/api\/(?:files|output)\//.test(value))return decodeURIComponent(new URL(value).pathname.replace(/^\/api\/(?:files|output)\//,""));return value;}
const fileUrl=(file:string)=>"/api/files/"+encodeURIComponent(file);
type Lane=ScenarioType;
type Plan={id:string;projectId:string;lane:Lane;scriptId:string;sourceHash:string;parameters:any;actor?:any;imageConsent?:{maxGridPoints:number;authorizedAt:string};needsImageConfirmation?:boolean;status:string;createdAt:string;updatedAt:string;prompt:string;references:string[];referenceHashes?:{file:string;hash:string}[];videoReferenceHashes?:{file:string;hash:string}[];gridHash?:string;videoHash?:string;preserveProduct:boolean;originalProduct?:string;quote?:any;quoteRevision?:number;receiptId?:string;frames?:{id:string;shotId:string;file:string;backgroundFile?:string;index:number}[];gridFile?:string;videoQuote?:any;videoQuoteRevision?:number;videoReceiptId?:string;videoFile?:string;videoStatus?:string;narratedTimeline?:TimelineSpec;voiceHash?:string;composition?:any;error?:string;backgroundError?:string};
export class StoryboardGeneration{
 private active=new Map<string,Promise<any>>();private queues=new Map<string,Promise<unknown>>();private closed=false;private timer?:ReturnType<typeof setInterval>;private running?:Promise<void>;private authorizations=new Map<string,string|undefined>();
 constructor(private records:StudioRecordStore,private neowow:()=>NeowowCompatibility,private restoreAuthorization?:(parameters:any)=>Promise<string|null|undefined>,private compose?:(plan:Plan,version:number)=>Promise<any>){}
 start(intervalMs=5000){if(this.closed||this.timer||intervalMs<=0)return;this.timer=setInterval(()=>{void this.runOnce().catch(()=>{});},intervalMs);this.timer.unref();void this.runOnce().catch(()=>{});}
 runOnce(){if(this.closed)return Promise.resolve();if(this.running)return this.running;
  const operation=(async()=>{for(const lane of ["commerce","topic"] as const){
   const rows=this.records.list({lane,prefix:lane+"/library/project-"}).filter(row=>!row.deleted&&/\/storyboard-ai\/[^/]+$/.test(row.key));
   for(const row of rows){if(this.closed)return;const plan=row.value.value as Plan;
    const automatic=plan.parameters.automatic===true;
    if(plan.backgroundError||plan.needsImageConfirmation||/UNKNOWN|FAILED|AWAITING_CONFIRMATION|REQUOTE/.test(plan.status)||/UNKNOWN|FAILED|AWAITING_CONFIRMATION|REQUOTE/.test(plan.videoStatus??"")||this.queues.has(plan.id))continue;
    if(automatic?(!plan.receiptId&&!plan.actor?.receiptId||plan.composition?.status==="done"):(!plan.actor?.receiptId||plan.gridFile))continue;
    try{
     let authorization=this.authorizations.get(plan.id);
     if(!this.authorizations.has(plan.id)){const restored=await this.restoreAuthorization?.(plan.parameters);if(restored===undefined)continue;authorization=restored??undefined;this.authorizations.set(plan.id,authorization);}
     if(automatic)await this.advance(lane,plan.projectId,plan.id,authorization);else await this.query(lane,plan.projectId,plan.id,authorization);
    }catch(error){if(this.closed)return;await this.once("background-error:"+plan.id,async()=>{const current=this.read(lane,plan.projectId,plan.id);current.plan.backgroundError=(error as Error).message.slice(0,1000);this.write(current.plan,current.row.version);});}
   }
  }})().finally(()=>{this.running=undefined;});this.running=operation;return operation;
 }
 private async advance(lane:Lane,projectId:string,id:string,authorization?:string){
  const {plan}=this.read(lane,projectId,id);
  if(!plan.gridFile)return this.query(lane,projectId,id,authorization);
  if(!plan.frames?.length)return this.adopt(lane,projectId,id);
  if(!plan.videoQuote)return this.previewVideo(lane,projectId,id,{model:plan.parameters.videoModel,resolution:plan.parameters.videoResolution},authorization);
  // A quote is a durable waiting gate. Only confirmVideo can dispatch a video.
  if(!plan.videoReceiptId)return;
  if(!plan.videoFile)return this.queryVideo(lane,projectId,id,authorization);
  if(plan.status!=="film-adopted")return this.adoptVideo(lane,projectId,id);
  return this.once("auto-compose:"+id,async()=>{
   const current=this.read(lane,projectId,id),project=await this.current(current.plan);if(!this.compose)throw new Error("本地合成服务尚未连接");
   const result=await this.compose(current.plan,project.row.version);if(this.closed)return;
   current.plan.composition=result;this.write(current.plan,current.row.version);
   if(["failed","interrupted","cancelled"].includes(result.status))throw new Error(result.error??"本地合成已停止，请在导出页处理原合成任务后继续托管");
  });
 }
 async resume(lane:Lane,projectId:string,id:string,authorization?:string){return this.once("resume:"+id,async()=>{const {row,plan}=this.read(lane,projectId,id);if(!plan.parameters.automatic)throw new Error("此计划未启用后台托管");await this.current(plan);this.authorizations.set(id,authorization);delete plan.backgroundError;this.write(plan,row.version);return this.expose(plan);});}
 private key(lane:Lane,projectId:string,id:string){return lane+"/library/project-"+encodeURIComponent(projectId)+"/storyboard-ai/"+id;}
 private project(lane:Lane,id:string){const key=lane+"/"+encodeURIComponent(id),row=this.records.get({lane,key});if(!row||row.deleted)throw new Error("工程不存在");return {row,key,snapshot:ProjectSnapshotSchema.parse(row.value)};}
 private read(lane:Lane,projectId:string,id:string){z.string().uuid().parse(id);const row=this.records.get({lane,key:this.key(lane,projectId,id)});if(!row||row.deleted)throw new Error("AI分镜计划不存在");return {row,plan:row.value.value as Plan};}
 private write(plan:Plan,version:number){if(this.closed)throw new Error("分镜服务已关闭");plan.updatedAt=new Date().toISOString();return this.records.write({records:[{lane:plan.lane,key:this.key(plan.lane,plan.projectId,plan.id),expectedVersion:version,value:{id:plan.id,name:"AI九宫格与整片",value:plan}}]})[0];}
 private normalizeActor(lane:Lane,projectId:string){
  let project=this.project(lane,projectId);const source=project.snapshot,rows=characterRows({lane,records:this.records});let actor=source.direction?.presenter;
  if(source.direction?.videoMode&&source.direction.videoMode!=="presenter")return project;
  if(!actor&&source.direction?.videoMode==="presenter")actor=PresenterSchema.parse(rows.find(row=>row.isDefault)??PRESENTERS[0]);
  if(!actor)return project;
  if(!actor.referenceImages?.length){const cached=rows.find(row=>(!actor!.id||row.id===actor!.id)&&row.name===actor!.name&&row.appearance===actor!.appearance&&row.voice===actor!.voice&&row.referenceImages?.length);if(cached)actor={...actor,id:cached.id,referenceImages:cached.referenceImages};}
  if(JSON.stringify(actor)!==JSON.stringify(source.direction?.presenter)){
    const next={...source,direction:{...source.direction,presenter:actor},...(!source.direction?.presenter?{style:{...(source.style??STYLE_RECIPES[3].style),voice:actor.voice,voiceRate:actor.voiceProfile?.speed??1}}:{})},writes:any[]=[{lane,key:project.key,expectedVersion:project.row.version,value:next}],cursor=this.records.get({lane,key:lane});
    if(cursor&&!cursor.deleted&&(cursor.value.sku?.skuId??cursor.value.topic?.projectId)===projectId)writes.push({lane,key:lane,expectedVersion:cursor.version,value:next});this.records.write({records:writes});project=this.project(lane,projectId);
  }
  return project;
 }
 private async gridQuote(plan:Plan,authorization?:string){const timeline=savedTimeline(this.project(plan.lane,plan.projectId).snapshot,plan.lane),parameters=plan.parameters;return this.neowow().preview({kind:"image",model:parameters.model,sessionId:parameters.sessionId,size:parameters.size,quality:parameters.quality,aspect:timeline.aspectRatio,images:plan.references,prompt:plan.prompt,imageCount:1,outputFormat:"png",accountId:parameters.accountId,deviceFingerprint:parameters.deviceFingerprint},{projectId:plan.projectId,lane:plan.lane,scriptId:plan.scriptId,purpose:"storyboard-grid:"+plan.id},authorization);}
 private async attachActor(plan:Plan,version:number,file:string){
  const project=await this.current(plan),actor=plan.actor;if(!actor)throw new Error("人物计划不存在");const image=await loadImage(file);if(image.width<96||image.height<96||Math.abs(image.width/image.height-1)>.03)throw new Error("定妆照应为2x2方形四视图，请核对原任务结果");
  const location=plan.lane+"/library/presenters/"+actor.characterId,existing=this.records.get({lane:plan.lane,key:location});if((existing?.version??0)!==actor.characterVersion)throw Object.assign(new Error("人物库已更新；定妆照保留在原任务中，请重新选择人物后预览"),{statusCode:409});
  const now=new Date().toISOString(),character={...PresenterSchema.parse(actor.character),id:actor.characterId,referenceImages:[fileUrl(file)],createdAt:existing?.value?.value?.createdAt??now,updatedAt:now},next={...project.snapshot,direction:{...project.snapshot.direction,presenter:character}};
  actor.file=file;actor.status="SUCCESS";plan.references=[file,...plan.references].slice(0,9);plan.referenceHashes=await this.fileHashes(plan.references);plan.prompt="Reference image 1 is the identity sheet: use the same natural adult face, hairstyle and clothing in all occupied cells; no face swapping or plastic doll features.\n"+plan.prompt;plan.sourceHash=await this.digest(next,plan.lane);plan.status="character-ready";
  const sheetId=actor.quote.token,writes:any[]=[{lane:plan.lane,key:project.key,expectedVersion:project.row.version,value:next},{lane:plan.lane,key:location,expectedVersion:actor.characterVersion,value:{id:actor.characterId,name:character.name,value:character}},{lane:plan.lane,key:plan.lane+"/library/character-sheets/"+sheetId,expectedVersion:0,value:{id:sheetId,name:"自动人物四视图",value:{file,url:fileUrl(file),prompt:actor.prompt,rowId:actor.receiptId,status:"completed",createdAt:now}}},{lane:plan.lane,key:this.key(plan.lane,plan.projectId,plan.id),expectedVersion:version,value:{id:plan.id,name:"AI九宫格与整片",value:plan}}];
  const metadataKey=plan.lane+"/library/project-"+encodeURIComponent(plan.projectId)+"/metadata/latest",metadata=this.records.get({lane:plan.lane,key:metadataKey});writes.push({lane:plan.lane,key:metadataKey,expectedVersion:metadata?.version??0,value:{id:"latest",name:"metadata",value:{...(metadata?.value?.value??{}),characterId:actor.characterId}}});
  const cursor=this.records.get({lane:plan.lane,key:plan.lane});if(cursor&&!cursor.deleted&&(cursor.value.sku?.skuId??cursor.value.topic?.projectId)===plan.projectId)writes.push({lane:plan.lane,key:plan.lane,expectedVersion:cursor.version,value:next});if(this.closed)throw new Error("分镜服务已关闭");this.records.write({records:writes});
 }
 private async digest(snapshot:ProjectSnapshot,lane:Lane,legacy=false){
  snapshot=ProjectSnapshotSchema.parse(snapshot);
  let timeline=savedTimeline(snapshot,lane);if(!legacy&&timeline.brand&&!timeline.brand.name&&!timeline.brand.outroText&&!timeline.brand.logoPath&&timeline.brand.color==="#FFFFFF"){timeline={...timeline,brand:undefined};}
  const files=[...new Set([...(snapshot.sku?.images??[]).map(image=>image.file),snapshot.sku?.heroAlphaPngPath,...(snapshot.direction?.presenter?.referenceImages??[]),...timeline.shots.map(shot=>shot.visualAssetPath)].filter((file):file is string=>!!file).map(referenceFile))];
  const hashes=[];for(const file of files){if(/^https?:|^data:/.test(file))hashes.push([file,checksum(file)]);else hashes.push([file,checksum(await fs.readFile(file))]);}
  return checksum(JSON.stringify({timeline,direction:snapshot.direction,sku:snapshot.sku,topic:snapshot.topic,foreground:snapshot.foreground,background:snapshot.background,hashes},(_key,item)=>item&&typeof item==="object"&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item));
 }
 private async current(plan:Plan){const project=this.project(plan.lane,plan.projectId);if(await this.digest(project.snapshot,plan.lane)!==plan.sourceHash&&await this.digest(project.snapshot,plan.lane,true)!==plan.sourceHash)throw Object.assign(new Error("脚本、画面或参考已变化，请重新预览；已生成的结果仍保留"),{statusCode:409});return project;}
 private async fileHashes(files:string[]){return Promise.all(files.map(async file=>({file,hash:checksum(await fs.readFile(file))})));}
 private async assertHashes(files:{file:string;hash:string}[]=[]){for(const item of files)if(checksum(await fs.readFile(item.file))!==item.hash)throw Object.assign(new Error("已预览的参考文件已变化，请重新试算"),{statusCode:409});}
 private imageQuoteTokens(plan:Plan){return [...new Set([plan.quote?.token,plan.receiptId,...(plan.actor&&!plan.actor.file?[plan.actor.quote?.token,plan.actor.receiptId]:[])].filter((token):token is string=>!!token))];}
 private expose(plan:Plan){const automaticStage=!plan.parameters.automatic?undefined:plan.backgroundError?"paused":plan.composition?.status==="done"?"done":plan.status==="film-adopted"?"composing":plan.videoFile?"adopting-video":plan.videoReceiptId?"generating-video":plan.videoQuote?"awaiting-video-confirmation":plan.frames?.length?"preparing-narration":plan.gridFile?"cropping":plan.receiptId?"generating-image":plan.actor?.receiptId?"generating-actor":"awaiting-image-confirmation";return {...plan,automaticStage,canRefreshImageQuote:!!plan.quote&&!plan.gridFile&&this.imageQuoteTokens(plan).every(token=>this.neowow().canRequote(token)),canRefreshVideoQuote:!plan.videoFile&&(!plan.videoQuote||this.neowow().canRequote(plan.videoReceiptId??plan.videoQuote.token)),gridUrl:plan.gridFile?fileUrl(plan.gridFile):undefined,frames:plan.frames?.map(frame=>({...frame,url:fileUrl(frame.file)})),videoUrl:plan.videoFile?fileUrl(plan.videoFile):undefined};}
 list(lane:Lane,projectId:string){return this.records.list({lane,prefix:this.key(lane,projectId,"")}).filter(row=>!row.deleted).map(row=>this.expose(row.value.value));}
 private async once(key:string,operation:()=>Promise<any>){if(this.closed)throw new Error("分镜服务已关闭");const existing=this.active.get(key);if(existing)return existing;const id=key.slice(key.indexOf(":")+1),prior=this.queues.get(id)??Promise.resolve();const pending=prior.catch(()=>{}).then(()=>{if(this.closed)throw new Error("分镜服务已关闭");return operation();}).finally(()=>{this.active.delete(key);if(this.queues.get(id)===pending)this.queues.delete(id);});this.active.set(key,pending);this.queues.set(id,pending);return pending;}
 async prepare(lane:Lane,projectId:string,raw:any,authorization?:string){
  const parameters=z.object({operationId:z.string().uuid().optional(),sessionId:z.string().min(1).max(200),model:z.enum(["gpt-image-2.6-flare","gpt-image-2.6-sunburst"]).default("gpt-image-2.6-flare"),size:z.enum(["1K","2K","4K"]).default("2K"),quality:z.enum(["low","medium","high"]).default("medium"),accountId:z.string().min(1),deviceFingerprint:z.string().min(1),automatic:z.boolean().default(false),videoModel:z.string().min(1).max(200).default("neo-video-2-0"),videoResolution:z.enum(["480p","720p","1080p"]).default("720p")}).parse(raw),id=parameters.operationId??randomUUID();
  return this.once("prepare:"+id,async()=>{
   const existing=this.records.get({lane,key:this.key(lane,projectId,id)});if(existing){const plan=existing.value.value as Plan,prior={automatic:false,videoModel:"neo-video-2-0",videoResolution:"720p",...plan.parameters};if(Object.entries(parameters).some(([key,value])=>prior[key]!==value))throw new Error("同一操作参数已变化，请重新建立计划");await this.current(plan);if(plan.quote)return this.expose(plan);}
   const project=this.normalizeActor(lane,projectId),timeline=savedTimeline(project.snapshot,lane);if(timeline.shots.length<2||timeline.shots.length>9)throw new Error("AI九宫格需要2至9个分镜");if(timeline.shots.some(shot=>shot.referenceCut?.locked))throw new Error("锁定的参考镜头不能被AI九宫格替换");
   const references=[...(!project.snapshot.direction?.videoMode||project.snapshot.direction.videoMode==="presenter"?project.snapshot.direction?.presenter?.referenceImages??[]:[]),...(project.snapshot.sku?.images??[]).slice(0,3).map(image=>image.file)];
   if(!references.length&&project.snapshot.foreground)references.push(await persistPictureSource(project.snapshot.foreground.url,lane));
   const refs:string[]=[];for(const reference of [...new Set(references.map(referenceFile))].slice(0,9)){
    if(reference.startsWith("data:image/")){refs.push(await persistPictureSource(reference,lane));continue;}
    if(/^https:\/\//.test(reference)){refs.push((await persistAssetCandidate(reference,lane)).file);continue;}
    if(!registeredStudioAsset(reference)&&!registeredStudioOutput(reference))throw new Error("请先上传并登记参考图片");refs.push(reference);
   }
   const preserveProduct=lane==="commerce"&&timeline.shots.some(shot=>shot.preserveOriginalPixels),originalProduct=project.snapshot.sku?.heroAlphaPngPath??project.snapshot.sku?.images?.[0]?.file;
   if(preserveProduct&&!originalProduct)throw new Error("商品保真模式需要已上传的商品原图");
   const prompt=[visualModeGuidance(project.snapshot.direction),"Create a production storyboard as one exact 3 by 3 uniform grid, read left to right then top to bottom. Nine equal edge-to-edge cells, no borders, gutters, labels, subtitles, captions or watermarks.","Each cell has the same aspect ratio as the overall image. Preserve one consistent environment, wardrobe, character identity and lighting across all occupied cells.",preserveProduct?"Background plates only: do not draw, redesign or include the referenced product. Leave clear central space for the exact original product photo to be composited later.":"Use uploaded character and product references consistently without inventing logos or text.",...timeline.shots.map((shot,index)=>"Cell "+(index+1)+": "+visualPrompt(shot.description??shot.headline,shot.camera,timeline.look,false)),"Unused cells after "+timeline.shots.length+" are empty neutral background."].join("\n");
   const now=new Date().toISOString(),plan:Plan=existing?existing.value.value:{id,projectId,lane,scriptId:this.records.get({lane,key:lane+"/library/project-"+encodeURIComponent(projectId)+"/metadata/latest"})?.value?.value?.selectedScriptId??"current",sourceHash:await this.digest(project.snapshot,lane),parameters,status:"preparing",createdAt:now,updatedAt:now,prompt,references:refs,preserveProduct,originalProduct};
   const saved=existing??this.write(plan,0);
   plan.referenceHashes=await this.fileHashes(plan.references);
   const actor=!project.snapshot.direction?.videoMode||project.snapshot.direction.videoMode==="presenter"?project.snapshot.direction?.presenter:undefined;
   if(actor&&!actor.referenceImages?.length){
     const candidateActor=actor.id?this.records.get({lane,key:lane+"/library/presenters/"+actor.id}):undefined,existingActor=candidateActor&&candidateActor.value.value.name===actor.name&&candidateActor.value.value.appearance===actor.appearance&&candidateActor.value.value.voice===actor.voice?candidateActor:undefined;
     plan.actor={character:{...actor,...(actor.id&&!existingActor?{isDefault:false}:{})},characterId:existingActor?actor.id:randomUUID(),characterVersion:existingActor?.version??0,prompt:characterSheetPrompt(actor.name,actor.appearance),status:"quoted"};
     plan.actor.quote=await this.neowow().preview({kind:"image",model:parameters.model,sessionId:parameters.sessionId,size:parameters.size,quality:parameters.quality,aspect:"1:1",images:[],prompt:plan.actor.prompt,imageCount:1,outputFormat:"png",accountId:parameters.accountId,deviceFingerprint:parameters.deviceFingerprint},{projectId,lane,scriptId:plan.scriptId,purpose:"storyboard-character:"+id},authorization);
   }
   plan.quote=await this.gridQuote(plan,authorization);plan.status="quoted";this.write(plan,saved.version);return this.expose(plan);
  });
 }
 async refreshImageQuote(lane:Lane,projectId:string,id:string,authorization?:string){return this.once("refresh-image:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id),tokens=this.imageQuoteTokens(plan);if(plan.gridFile||tokens.some(token=>!this.neowow().canRequote(token)))throw Object.assign(new Error("图片任务已提交或需要核对，请查询原任务；不会重复生成"),{statusCode:409});
  await this.current(plan);await this.assertHashes(plan.referenceHashes);
  if(plan.actor&&!plan.actor.file){plan.actor.quote=await this.neowow().preview({kind:"image",model:plan.parameters.model,sessionId:plan.parameters.sessionId,size:plan.parameters.size,quality:plan.parameters.quality,aspect:"1:1",images:[],prompt:plan.actor.prompt,imageCount:1,outputFormat:"png",accountId:plan.parameters.accountId,deviceFingerprint:plan.parameters.deviceFingerprint},{projectId,lane,scriptId:plan.scriptId,purpose:"storyboard-character:"+id},authorization);delete plan.actor.receiptId;plan.actor.status="quoted";}
  plan.quote=await this.gridQuote(plan,authorization);plan.quoteRevision=(plan.quoteRevision??0)+1;await this.current(plan);await this.assertHashes(plan.referenceHashes);this.neowow().supersedeUnsubmitted(tokens);delete plan.receiptId;delete plan.imageConsent;delete plan.backgroundError;delete plan.error;plan.needsImageConfirmation=!!plan.actor?.file;plan.status="quoted";this.write(plan,row.version);return this.expose(plan);
 });}
 async confirm(lane:Lane,projectId:string,id:string,confirmed:unknown,authorization?:string,quoteToken?:string){return this.once("confirm:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id);if(confirmed!==true)throw new Error("请明确确认本次图片模型、参考和积分");this.authorizations.set(id,authorization);
  if(plan.receiptId){const original=await this.neowow().status(plan.receiptId,authorization);if(original.status!=="AWAITING_CONFIRMATION")return {...original,planId:id};}
  await this.current(plan);await this.assertHashes(plan.referenceHashes);if(!plan.quote)throw new Error("请先试算AI九宫格积分");
  if((quoteToken||plan.quoteRevision||plan.needsImageConfirmation)&&quoteToken!==plan.quote.token)throw Object.assign(new Error("图片报价已更新，请核对本次报价后重新确认"),{statusCode:409});
  if(plan.actor&&!plan.actor.file){
    if(!plan.actor.receiptId){plan.actor.receiptId=plan.actor.quote.token;plan.imageConsent={maxGridPoints:plan.quote.points,authorizedAt:new Date().toISOString()};plan.status="actor-submitting";this.write(plan,row.version);}
    const original=await this.neowow().submit(plan.actor.receiptId,true,authorization);return {...original,planId:id,step:"character"};
  }
  if(!plan.receiptId){plan.receiptId=plan.quote.token;plan.status="submitting";plan.needsImageConfirmation=false;this.write(plan,row.version);}
  const result=await this.neowow().submit(plan.receiptId!,true,authorization);return {...result,planId:id};
 });}
 async query(lane:Lane,projectId:string,id:string,authorization?:string){return this.once("query:"+id,async()=>{
  let {row,plan}=this.read(lane,projectId,id);this.authorizations.set(id,authorization);delete plan.backgroundError;
  if(plan.actor?.receiptId&&!plan.actor.file){
    const receipt=await this.neowow().status(plan.actor.receiptId,authorization);plan.actor.status=receipt.status;plan.error=receipt.error;
    if(receipt.status!=="SUCCESS"||!receipt.files?.[0]?.file){plan.status="actor-"+receipt.status;this.write(plan,row.version);return {...this.expose(plan),actorReceipt:receipt};}
    await this.attachActor(plan,row.version,receipt.files[0].file);({row,plan}=this.read(lane,projectId,id));
  }
  if(plan.actor?.file&&!plan.receiptId&&!plan.needsImageConfirmation){
    await this.current(plan);await this.assertHashes(plan.referenceHashes);const prior=plan.quote,newQuote=await this.gridQuote(plan,authorization);plan.quote=newQuote;
    const authorized=plan.imageConsent&&Date.now()-Date.parse(plan.imageConsent.authorizedAt)<=30*60000&&newQuote.points<=plan.imageConsent.maxGridPoints&&newQuote.model===prior.model&&newQuote.resolution===prior.resolution&&newQuote.aspect===prior.aspect;
    if(!authorized){plan.quoteRevision=(plan.quoteRevision??0)+1;plan.needsImageConfirmation=true;plan.status="quoted";plan.error="定妆已完成；九宫格最新报价需要重新确认，不会重复生成定妆照";this.write(plan,row.version);return this.expose(plan);}
    plan.receiptId=newQuote.token;plan.status="submitting";this.write(plan,row.version);
    await this.neowow().submit(plan.receiptId!,true,authorization);({row,plan}=this.read(lane,projectId,id));
  }
  if(!plan.receiptId)return this.expose(plan);const receipt=await this.neowow().status(plan.receiptId,authorization);
  if(receipt.status==="SUCCESS"&&receipt.files?.[0]?.file){if(plan.gridFile===receipt.files[0].file&&plan.gridHash&&checksum(await fs.readFile(plan.gridFile!))!==plan.gridHash)throw new Error("九宫格结果文件已变化，请从原任务恢复");plan.gridFile=receipt.files[0].file;plan.gridHash=checksum(await fs.readFile(plan.gridFile!));if(!["adopted","film-adopted"].includes(plan.status))plan.status="ready";}else if(!["adopted","ready"].includes(plan.status))plan.status=receipt.status;
  plan.error=receipt.error;this.write(plan,row.version);return {...this.expose(plan),receipt};
 });}

 async adopt(lane:Lane,projectId:string,id:string){return this.once("adopt:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id);if(plan.status==="adopted")return this.expose(plan);const project=await this.current(plan);if(!plan.gridFile)throw new Error("请先查询并下载已完成的九宫格");
  if(plan.gridHash&&checksum(await fs.readFile(plan.gridFile!))!==plan.gridHash)throw new Error("九宫格结果已变化，请查询原任务");
  const timeline=savedTimeline(project.snapshot,lane),image=await loadImage(plan.gridFile);if(image.width<96||image.height<96||image.width*image.height>50000000)throw new Error("九宫格图片尺寸无效");const [ratioW,ratioH]=timeline.aspectRatio.split(":").map(Number);if(Math.abs(image.width/image.height-ratioW/ratioH)/(ratioW/ratioH)>.02)throw new Error("九宫格结果比例与项目不一致，请核对原图");
  const directory=path.join(studioStateRoot(),"storyboards",lane,id);await fs.mkdir(directory,{recursive:true});const frames=[];const product=plan.preserveProduct&&plan.originalProduct?await loadImage(plan.originalProduct):undefined;
  for(const [index,shot] of timeline.shots.entries()){
   const column=index%3,line=Math.floor(index/3),x=Math.floor(column*image.width/3),y=Math.floor(line*image.height/3),width=Math.floor((column+1)*image.width/3)-x,height=Math.floor((line+1)*image.height/3)-y,canvas=createCanvas(width,height),context=canvas.getContext("2d");context.drawImage(image,x,y,width,height,0,0,width,height);
   const backgroundFile=path.join(directory,"background-"+String(index+1).padStart(2,"0")+".png");await fs.writeFile(backgroundFile,await canvas.encode("png"));registerStudioAsset(backgroundFile);
   if(product){const scale=Math.min(width*.72/product.width,height*.6/product.height),w=product.width*scale,h=product.height*scale;context.drawImage(product,(width-w)/2,(height-h)/2,w,h);}
   const file=path.join(directory,"frame-"+String(index+1).padStart(2,"0")+".png");await fs.writeFile(file,await canvas.encode("png"));registerStudioAsset(file);frames.push({id:randomUUID(),shotId:shot.shotId,file,backgroundFile,index});
  }
  await this.current(plan);const next={...project.snapshot,edits:{...project.snapshot.edits}};const writes:any[]=[];
  for(const frame of frames){const key=shotEditKey(lane,timeline,frame.shotId,Boolean(next.timelineOverride));next.edits[key]={...next.edits[key],visualAssetPath:frame.file};const candidate={id:frame.id,shotId:frame.index+1,timelineShotId:frame.shotId,scriptId:plan.scriptId,type:"ai_generated",sourceUrl:fileUrl(plan.gridFile),localFile:frame.file,url:fileUrl(frame.file),provider:"neowow",model:plan.parameters.model,prompt:plan.prompt,status:"ready",createdAt:new Date().toISOString(),generationPlan:{storyboardPlanId:id,index:frame.index,preserveProduct:plan.preserveProduct}};writes.push({lane,key:lane+"/library/project-"+encodeURIComponent(projectId)+"/assets/"+frame.id,expectedVersion:0,value:{id:frame.id,name:"assets",value:candidate}});}
  plan.frames=frames;plan.status="adopted";plan.sourceHash=await this.digest(next,lane);plan.updatedAt=new Date().toISOString();writes.push({lane,key:project.key,expectedVersion:project.row.version,value:next},{lane,key:this.key(lane,projectId,id),expectedVersion:row.version,value:{id,name:"AI九宫格与整片",value:plan}});
  const cursor=this.records.get({lane,key:lane});if(cursor&&!cursor.deleted&&(cursor.value.sku?.skuId??cursor.value.topic?.projectId)===projectId)writes.push({lane,key:lane,expectedVersion:cursor.version,value:next});this.records.write({records:writes});return this.expose(plan);
 });}
 async previewVideo(lane:Lane,projectId:string,id:string,raw:any,authorization?:string){return this.once("video-preview:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id),priorToken=plan.videoReceiptId??plan.videoQuote?.token;if(priorToken&&!this.neowow().canRequote(priorToken))throw Object.assign(new Error("视频已提交或提交状态待核对，请查询原任务；不会重复生成"),{statusCode:409});const project=await this.current(plan);if(plan.status!=="adopted"||!plan.frames?.length)throw new Error("请先采用九宫格关键帧");
  const directory=path.join(studioStateRoot(),"storyboards",lane,id,"narration");await fs.mkdir(directory,{recursive:true});
  let narrated=plan.narratedTimeline;if(!narrated?.voiceStemPath||!await fs.access(narrated.voiceStemPath).then(()=>true,()=>false))narrated=await createNarration(savedTimeline(project.snapshot,lane),directory);
  if(!narrated.voiceStemPath)throw new Error("口播时间轴未生成");registerStudioAsset(narrated.voiceStemPath);const duration=Math.ceil(narrated.totalDurationSec);if(duration>30)throw new Error("整片AI视频需要不超过30秒的实际口播，请缩短脚本后重建计划");
  const prompt=[visualModeGuidance(this.project(lane,projectId).snapshot.direction),"Produce one continuous edited visual film using these ordered keyframes. Follow the exact shot sequence and timecodes, with native cuts. No narration, speech, music, text, captions or watermarks; narration and subtitles are composed afterward from an aligned TTS track.",plan.preserveProduct?"Generate only backgrounds. Do not render the product; its unmodified original photograph is composited locally afterward.":"Keep the referenced identity, clothes, setting, lighting and product design consistent.",...narrated.shots.map((shot,index)=>shot.startSec.toFixed(2)+"–"+(shot.startSec+shot.durationSec).toFixed(2)+"s: reference image "+(index+1)+", "+visualPrompt(shot.description??shot.headline,shot.camera,narrated!.look,false))].join("\n");
  plan.videoReferenceHashes=await this.fileHashes(plan.frames.map(frame=>frame.backgroundFile??frame.file));
  plan.narratedTimeline=narrated;plan.voiceHash=checksum(await fs.readFile(narrated.voiceStemPath));
  plan.videoQuote=await this.neowow().preview({kind:"video",sessionId:plan.parameters.sessionId,model:z.string().min(1).max(200).parse(raw.model??"neo-video-2-0"),duration,resolution:z.enum(["480p","720p","1080p"]).parse(raw.resolution??"720p"),aspect:narrated.aspectRatio,prompt,images:plan.frames.map(frame=>frame.backgroundFile??frame.file),accountId:plan.parameters.accountId,deviceFingerprint:plan.parameters.deviceFingerprint},{projectId,lane,scriptId:plan.scriptId,purpose:"storyboard-film:"+id},authorization);
  await this.current(plan);await this.assertHashes(plan.videoReferenceHashes);if(priorToken)this.neowow().supersedeUnsubmitted([priorToken]);delete plan.videoReceiptId;delete plan.error;plan.videoQuoteRevision=(plan.videoQuoteRevision??0)+(priorToken?1:0);plan.videoStatus="quoted";this.write(plan,row.version);return this.expose(plan);
 });}
 async confirmVideo(lane:Lane,projectId:string,id:string,confirmed:unknown,authorization?:string,quoteToken?:string){return this.once("video-confirm:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id);if(confirmed!==true)throw new Error("请明确确认本次视频模型、分辨率、时长、参考方式和积分");this.authorizations.set(id,authorization);
  if(plan.videoReceiptId){const original=await this.neowow().status(plan.videoReceiptId,authorization);if(original.status!=="AWAITING_CONFIRMATION")return original;}
  await this.current(plan);await this.assertHashes(plan.videoReferenceHashes);if(!plan.videoQuote||!plan.narratedTimeline?.voiceStemPath)throw new Error("请先完成实际口播与视频真实积分预估");if((quoteToken||plan.videoQuoteRevision)&&quoteToken!==plan.videoQuote.token)throw Object.assign(new Error("视频报价已更新，请核对模型、规格和积分后重新确认"),{statusCode:409});if(checksum(await fs.readFile(plan.narratedTimeline.voiceStemPath))!==plan.voiceHash)throw new Error("口播文件已变化，请重新预估");if(confirmed!==true)throw new Error("请明确确认本次视频模型、分辨率、时长、参考方式和积分");
  if(!plan.videoReceiptId){plan.videoReceiptId=plan.videoQuote.token;plan.videoStatus="submitting";this.write(plan,row.version);}return this.neowow().submit(plan.videoReceiptId!,true,authorization);
 });}
 async queryVideo(lane:Lane,projectId:string,id:string,authorization?:string){return this.once("video-query:"+id,async()=>{const {row,plan}=this.read(lane,projectId,id);if(!plan.videoReceiptId)return this.expose(plan);const receipt=await this.neowow().status(plan.videoReceiptId,authorization);plan.videoStatus=receipt.status;if(receipt.status==="SUCCESS"&&receipt.files?.[0]?.file){if(plan.videoFile===receipt.files[0].file&&plan.videoHash&&checksum(await fs.readFile(plan.videoFile!))!==plan.videoHash)throw new Error("整片结果文件已变化，请从原任务恢复");plan.videoFile=receipt.files[0].file;plan.videoHash=checksum(await fs.readFile(plan.videoFile!));}plan.error=receipt.error;this.write(plan,row.version);return {...this.expose(plan),videoReceipt:receipt};});}
 async recover(lane:Lane,projectId:string,id:string,kind:"actor"|"image"|"video",taskId:string,authorization?:string){
  const {plan}=this.read(lane,projectId,id),token=kind==="video"?plan.videoReceiptId:kind==="actor"?plan.actor?.receiptId:plan.receiptId;if(!token)throw new Error("当前步骤没有已提交的原任务收据");
  await this.neowow().recover(token,taskId,{projectId,lane,scriptId:plan.scriptId},authorization);return kind==="video"?this.queryVideo(lane,projectId,id,authorization):this.query(lane,projectId,id,authorization);
 }
 async adoptVideo(lane:Lane,projectId:string,id:string){return this.once("adopt-video:"+id,async()=>{
  const {row,plan}=this.read(lane,projectId,id);if(plan.status==="film-adopted")return this.expose(plan);const project=await this.current(plan),timeline=plan.narratedTimeline;
  if(!plan.videoFile||!timeline?.voiceStemPath)throw new Error("整片视频或实际口播尚未完成");if(checksum(await fs.readFile(timeline.voiceStemPath))!==plan.voiceHash)throw new Error("口播文件已变化，请重新预估");
  if(plan.videoHash&&checksum(await fs.readFile(plan.videoFile!))!==plan.videoHash)throw new Error("整片结果文件已变化，请查询原任务");
  const metadata=JSON.parse((await execute(process.env.FFPROBE_BIN??"ffprobe",["-v","error","-show_streams","-show_format","-of","json",plan.videoFile],{windowsHide:true,timeout:30000})).stdout);const stream=metadata.streams?.find((item:any)=>item.codec_type==="video");if(!stream||Number(metadata.format?.duration)+1/timeline.fps<timeline.totalDurationSec)throw new Error("整片视频短于已对齐口播，保留原任务结果，请核对后处理");
  let plate=plan.videoFile;
  if(plan.preserveProduct&&plan.originalProduct){
   plate=path.join(studioStateRoot(),"storyboards",lane,id,"product-preserved.mp4");
   const product=await loadImage(plan.originalProduct),scale=Math.min(stream.width*.72/product.width,stream.height*.6/product.height),width=Math.max(2,Math.round(product.width*scale)),height=Math.max(2,Math.round(product.height*scale));
   await execute(process.env.FFMPEG_BIN??"ffmpeg",["-v","error","-nostdin","-y","-i",plan.videoFile,"-loop","1","-i",plan.originalProduct,"-filter_complex_threads","1","-filter_complex",`[1:v]scale=${width}:${height},format=rgba[p];[0:v][p]overlay=(W-w)/2:(H-h)/2:shortest=1[v]`,"-map","[v]","-an","-t",String(timeline.totalDurationSec),...softwareH264Options(),"-pix_fmt","yuv420p","-movflags","+faststart",plate],{windowsHide:true,timeout:180000});registerStudioAsset(plate);
  }
  await this.current(plan);if(this.closed)throw new Error("分镜服务已关闭");
  const shots=timeline.shots.map((shot,index)=>({...shot,visualAssetPath:plate,visualFit:"cover" as const,motionPreset:"static_locked" as const,referenceCut:{start:shot.startSec,end:shot.startSec+shot.durationSec,productImage:plan.originalProduct??plan.frames![index].file,locked:false,segment:{path:plate,offset:shot.startSec}}}));
  const next:ProjectSnapshot={...project.snapshot,style:{...project.snapshot.style!,transitionMode:"cut"},timelineOverride:{...timeline,transitionMode:"cut",plateVideoPath:undefined,shots},variant:-1,edits:{},captions:timeline.captions,stems:{...project.snapshot.stems,voiceStemPath:timeline.voiceStemPath,voiceBinding:timeline.voiceBinding,plateVideoPath:undefined}};
  plan.status="film-adopted";plan.sourceHash=await this.digest(next,lane);const writes:any[]=[{lane,key:project.key,expectedVersion:project.row.version,value:next},{lane,key:this.key(lane,projectId,id),expectedVersion:row.version,value:{id,name:"AI九宫格与整片",value:plan}}];
  for(const [index,shot] of shots.entries()){
    const assetId=randomUUID(),candidate={id:assetId,shotId:index+1,timelineShotId:shot.shotId,scriptId:plan.scriptId,type:"ai_generated",sourceUrl:fileUrl(plan.videoFile),localFile:plate,url:fileUrl(plate),provider:"neowow",model:plan.videoQuote?.model,status:"done",createdAt:new Date().toISOString(),generationPlan:{storyboardPlanId:plan.id,condition:{keyframe:plan.frames![index].file},segment:{start:shot.startSec,end:shot.startSec+shot.durationSec}}};
    writes.push({lane,key:lane+"/library/project-"+encodeURIComponent(projectId)+"/assets/"+assetId,expectedVersion:0,value:{id:assetId,name:"AI整片镜头候选",value:candidate}});
  }
  const cursor=this.records.get({lane,key:lane});if(cursor&&!cursor.deleted&&(cursor.value.sku?.skuId??cursor.value.topic?.projectId)===projectId)writes.push({lane,key:lane,expectedVersion:cursor.version,value:next});this.records.write({records:writes});return this.expose(plan);
 });}
 close(){this.closed=true;if(this.timer)clearInterval(this.timer);this.authorizations.clear();}
}
