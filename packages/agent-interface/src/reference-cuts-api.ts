import {randomUUID} from "node:crypto";
import {z} from "zod";
import {TimelineSpecSchema,STYLE_RECIPES,type TimelineSpec,type ProjectSnapshot,type ScenarioType} from "@platform/contracts";
import {readAnalyzedReference} from "./reference-analyze.js";
import {analyzeLocalMedia} from "./media-edit.js";
type Changes={metadata:any;versions:{id:string;name:string;snapshot:ProjectSnapshot}[];assets:any[]};
type Context={id:string;lane:ScenarioType;snapshot:ProjectSnapshot;metadata:any;versions:any[];assets:any[];timeline:TimelineSpec;commit:(snapshot:ProjectSnapshot,changes:Changes)=>void};
const conflict=(message:string)=>Object.assign(new Error(message),{statusCode:409});
const local=(value:string)=>value.startsWith("/api/files/")?decodeURIComponent(value.slice("/api/files/".length)):value;
export async function referenceCutsApi(method:string|undefined,body:any,c:Context){
 const timeline=structuredClone(c.timeline),selected=String(c.metadata?.selectedScriptId??"current");
 if(method==="GET")return {scriptId:selected,reference:c.metadata?.sourceVideoUrl,shots:timeline.shots.filter(shot=>shot.referenceCut),projectImages:c.snapshot.sku?.images??[]};
 const images=c.snapshot.sku?.images?.map(image=>image.file)??[];
 const commit=(next:TimelineSpec,scriptId:string,assets:any[]=[],metadata:any={},title?:string,clearVoice=false)=>{
  const snapshot:ProjectSnapshot={...c.snapshot,timelineOverride:TimelineSpecSchema.parse(next),variant:-1,edits:{},captions:undefined,stems:clearVoice?{...c.snapshot.stems,voiceStemPath:undefined}:c.snapshot.stems,style:{...STYLE_RECIPES[3].style,...c.snapshot.style,transitionMode:"cut"}};
  c.commit(snapshot,{metadata:{...c.metadata,...metadata,selectedScriptId:scriptId},versions:[{id:scriptId,name:title??c.versions.find(v=>v.id===scriptId)?.name??"参考镜头",snapshot}],assets});
  return {scriptId,shots:next.shots,projectVersionUpdated:true};
 };
 if(method==="POST"){
  const reference=z.string().min(1).parse(body.reference);
  if(c.metadata?.sourceType!=="clone"||!images.length)throw new Error("需要参考复刻项目和已上传商品图");
  if(timeline.shots.every(shot=>shot.referenceCut)&&c.metadata.sourceVideoUrl===reference)return {scriptId:selected};
  if(c.versions.length||c.snapshot.timelineOverride)throw conflict("项目已有脚本，请使用新的复刻项目");
  const analyzed=await readAnalyzedReference(reference,c.lane),fps=timeline.fps;let frame=0;
  const shots=analyzed.shots.map((cut:any,index:number)=>{
   if(!Number.isFinite(cut.start)||!Number.isFinite(cut.end)||cut.start<0||cut.end<=cut.start||cut.end>analyzed.duration+0.001)throw new Error("服务端参考切点无效");
   const endFrame=Math.max(frame+1,Math.round(cut.end*fps)),startSec=frame/fps,durationSec=(endFrame-frame)/fps;frame=endFrame;
   return {shotId:"reference-"+(index+1),role:"scene",narration:" ",headline:"",description:c.snapshot.sku!.productName,startSec,durationSec,motionPreset:"static_locked",visualAssetPath:images[0],preserveOriginalPixels:true,
    referenceCut:{start:cut.start,end:cut.end,productImage:images[0],locked:false}};
  });
  const duration=frame/fps,id=randomUUID(),next=TimelineSpecSchema.parse({...timeline,variantId:"reference",shots,totalDurationSec:duration,captions:[],overlays:timeline.overlays.filter(item=>item.startSec<duration).map(item=>({...item,endSec:Math.min(item.endSec,duration)}))});
  const assets=shots.map((shot:any,index:number)=>({id:randomUUID(),projectId:c.id,scriptId:id,shotId:index+1,timelineShotId:shot.shotId,type:"product_image",status:"done",localFile:images[0],filePath:"/api/files/"+encodeURIComponent(images[0]),createdAt:new Date().toISOString()}));
  return commit(next,id,assets,{sourceVideoUrl:reference,status:"assets"},"A",true);
 }
 if(method!=="PATCH")throw new Error("参考镜头请求方法无效");
 if(body.scriptId!==selected)throw conflict("脚本版本已切换，请刷新");
 if(!timeline.shots.length||!timeline.shots.every(shot=>shot.referenceCut))throw new Error("当前脚本没有参考镜头时间线");
 if(body.action==="duplicate"){
  const id=randomUUID(),oldSnapshot={...c.snapshot,timelineOverride:timeline,variant:-1,edits:{},captions:undefined},count=c.versions.length+1;
  const currentPaths=new Set(timeline.shots.map(shot=>shot.shotId+"\0"+shot.visualAssetPath));
  const assets=c.assets.filter(asset=>asset.scriptId===selected&&currentPaths.has(asset.timelineShotId+"\0"+asset.localFile)).map(asset=>({...asset,id:randomUUID(),scriptId:id,createdAt:new Date().toISOString()}));
  c.commit(oldSnapshot,{metadata:{...c.metadata,selectedScriptId:id},versions:[{id:selected,name:c.versions.find(v=>v.id===selected)?.name??"A",snapshot:oldSnapshot},{id,name:count<=26?String.fromCharCode(64+count):String(count),snapshot:oldSnapshot}],assets});
  return {scriptId:id};
 }
 const shot=timeline.shots.find(shot=>shot.shotId===String(body.shotId))??timeline.shots[Number(body.shotId)-1];
 if(!shot?.referenceCut)throw new Error("参考分镜不存在");
 const cut=shot.referenceCut,assets:any[]=[];
 if(body.action==="lock"){
  cut.locked=z.boolean().parse(body.locked);
 }else if(body.action==="edit"){
  if(cut.locked)throw conflict("请先解锁这一镜");
  shot.description=z.string().trim().min(1).max(2000).parse(body.description);
  const image=local(z.string().min(1).parse(body.productImage??cut.productImage));
  if(!images.includes(image))throw new Error("请选择当前项目中的商品图");
  if(image!==cut.productImage){
   cut.productImage=image;delete cut.segment;shot.visualAssetPath=image;
   assets.push({id:randomUUID(),projectId:c.id,scriptId:selected,shotId:timeline.shots.indexOf(shot)+1,timelineShotId:shot.shotId,type:"product_image",status:"done",localFile:image,filePath:"/api/files/"+encodeURIComponent(image),createdAt:new Date().toISOString()});
  }
 }else if(body.action==="span"){
  const from=timeline.shots.indexOf(shot),to=timeline.shots.findIndex(item=>item.shotId===String(body.lastShotId));
  const lastIndex=to>=0?to:Number(body.lastShotId)-1;
  const source=c.assets.find(asset=>asset.id===body.assetId&&asset.scriptId===selected&&asset.timelineShotId===shot.shotId&&asset.localFile===shot.visualAssetPath);
  if(!source||lastIndex<from||lastIndex>=timeline.shots.length||!/\.(mp4|mov|m4v|webm)$/i.test(source.localFile))throw conflict("请选择已采用的视频素材和有效的连续镜头范围");
  const metadata=await analyzeLocalMedia({file:source.localFile}),span=timeline.shots.slice(from,lastIndex+1);
  const segment=cut.segment,offset=segment&&segment.path===source.localFile?segment.offset:0;
  if(!Number.isFinite(metadata.duration)||metadata.duration<=0||span.some(item=>item.referenceCut!.locked)||offset+span.at(-1)!.referenceCut!.end-cut.start>metadata.duration+1/timeline.fps+0.001)throw conflict("范围包含锁定镜头或超过素材时长");
  for(const item of span){
   item.referenceCut!.segment={path:source.localFile,offset:offset+item.referenceCut!.start-cut.start};item.visualAssetPath=source.localFile;
   if(item!==shot)assets.push({...source,id:randomUUID(),timelineShotId:item.shotId,shotId:timeline.shots.indexOf(item)+1,createdAt:new Date().toISOString()});
  }
 }else throw new Error("不支持的参考镜头操作");
 return commit(timeline,selected,assets);
}

