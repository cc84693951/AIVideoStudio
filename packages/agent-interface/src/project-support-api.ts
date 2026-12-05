import {buildShotCondition} from "./shot-condition.js";
import {qualityReviewApi} from "./quality-review-api.js";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {MetricEntrySchema,type ProjectSnapshot,type TimelineSpec,type ScenarioType} from "@platform/contracts";
import {StudioRecordStore} from "./project-store.js";
import {shotEditKey} from "./project-timeline.js";
import {persistAssetCandidate,assetAttribution} from "./asset-candidates.js";
type SupportContext={
 id:string;lane:ScenarioType;snapshot:ProjectSnapshot;records:StudioRecordStore;
 timeline:()=>TimelineSpec;
 get:(kind:string,id?:string)=>any;
 put:(kind:string,value:any,id?:string)=>any;
 entries:(kind:string)=>any[];
 update:(snapshot:ProjectSnapshot)=>unknown;
};
const fileUrl=(file:string)=>"/api/files/"+encodeURIComponent(file);
export async function projectSupportApi(action:string,method:string|undefined,body:any,url:URL,c:SupportContext):Promise<{value:any;type?:string}|undefined>{
 const reviewed=await qualityReviewApi(action,method,body,c);if(reviewed!==undefined)return {value:reviewed};
 const current=c.timeline();
 const scriptId=String(c.get("metadata")?.selectedScriptId??"current");
 const candidates=()=>c.entries("assets").map(item=>({...item,selected:item.scriptId===scriptId&&current.shots.some(shot=>shot.shotId===item.timelineShotId&&shot.visualAssetPath===item.localFile)}));
 const shotFor=(value:unknown)=>current.shots.find(s=>s.shotId===value)||current.shots[Number(value)-1];
 const ensureScript=()=>{if(body.scriptId&&body.scriptId!==scriptId)throw new Error("当前脚本版本已切换，请刷新后再操作");};
 const apply=(asset:any,shot:any)=>{
  const key=shotEditKey(c.lane,current,shot.shotId,Boolean(c.snapshot.timelineOverride));
  c.update({...c.snapshot,edits:{...c.snapshot.edits,[key]:{...c.snapshot.edits[key],visualAssetPath:asset.localFile}}});
 };
 if(action==="shot-condition"&&method==="POST"){
  ensureScript();const result=await buildShotCondition(c.snapshot,c.lane,scriptId,body,candidates());c.put("shot-conditions",result,result.id);return {value:result};
 }
 if(action==="assets"){
  if(method==="GET")return {value:candidates().filter(item=>url.searchParams.get("allScripts")==="1"||item.scriptId===(url.searchParams.get("scriptId")??scriptId)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
  if(method==="POST"){
   ensureScript();
   const shot=shotFor(body.shotId);if(!shot)throw new Error("分镜不存在");
   const source=z.string().min(1).parse(body.sourceUrl);
   if(body.providerTaskId){
    const existing=candidates().find(item=>item.providerTaskId===body.providerTaskId&&item.timelineShotId===shot.shotId&&item.scriptId===scriptId);
    if(existing)return {value:existing};
   }
   const media=await persistAssetCandidate(source,c.lane),id=randomUUID();
   const asset={id,projectId:c.id,scriptId,shotId:current.shots.indexOf(shot)+1,timelineShotId:shot.shotId,type:({ai_generate:"ai_generated",ai_generated:"ai_generated",product_image:"product_image",user_upload:"user_upload"} as Record<string,string>)[body.type]??"ai_generated",
    status:"done",selected:body.select!==false,filePath:media.url,localFile:media.file,sourceUrl:source.startsWith("data:")?"user-provided":source,
    thumbnailPath:body.thumbnailPath,providerTaskId:body.providerTaskId,provider:body.provider,model:body.model,prompt:typeof body.prompt==="string"?body.prompt.slice(0,20000):undefined,
    generationPlan:body.generationPlan,originalFile:media.originalFile,originalUrl:media.originalUrl,sourceFormat:media.sourceFormat,lastFrameUrl:media.lastFrameUrl,width:media.width,height:media.height,duration:media.duration,createdAt:new Date().toISOString()};
   // Candidate first: an interrupted selection keeps the take recoverable. GET
   // derives selection from the canonical timeline rather than a cached flag.
   c.put("assets",asset,id);if(body.select!==false)apply(asset,shot);
   return {value:asset};
  }
  if(method==="PATCH"){
   ensureScript();
   const asset=candidates().find(item=>item.id===body.assetId);if(!asset)throw new Error("素材候选不存在");
   const shot=shotFor(body.shotId??asset.timelineShotId);if(!shot)throw new Error("分镜不存在");
   if((asset.scriptId!==scriptId||asset.timelineShotId!==shot.shotId)&&!body.reuse)throw new Error("素材属于其他脚本或分镜，需要明确复用");
   if(asset.scriptId!==scriptId||asset.timelineShotId!==shot.shotId){
    const copy={...asset,id:randomUUID(),scriptId,shotId:current.shots.indexOf(shot)+1,timelineShotId:shot.shotId,createdAt:new Date().toISOString()};
    c.put("assets",copy,copy.id);apply(copy,shot);return {value:{...copy,selected:true}};
   }
   apply(asset,shot);return {value:{...asset,selected:true}};
  }
 }
 if(action==="metrics"){
  const prefix=c.lane+"/library/metrics/";
  const rows=()=>c.records.list({lane:c.lane,prefix}).filter(row=>!row.deleted&&row.value?.value?.projectId===c.id).map(row=>({id:row.value.id,...row.value.value})).sort((a,b)=>(b.createdAt??b.date).localeCompare(a.createdAt??a.date));
  if(method==="GET")return {value:{metrics:rows()}};
  if(method==="POST"){
   const number=(value:unknown)=>Math.max(0,Math.floor(Number(value)||0));
   const date=body.publishedAt?new Date(Number(body.publishedAt)||body.publishedAt):new Date();
   if(!Number.isFinite(date.getTime()))throw new Error("发布日期无效");
   const record=MetricEntrySchema.parse({
    projectId:c.id,platform:body.platform??"抖音",date:body.date??date.toLocaleDateString("sv-SE",{timeZone:"America/Los_Angeles"}),currency:body.currency??"CNY",
    views:number(body.views),clicks:number(body.clicks),likes:number(body.likes),comments:number(body.comments),shares:number(body.shares),saves:number(body.saves),orders:number(body.orders),
    revenue:Math.max(0,Number(body.revenue)||0),cost:Math.max(0,Number(body.cost)||0),
    style:body.style??c.snapshot.direction?.style??"custom",category:body.category??c.snapshot.direction?.category,hookId:body.hookId,
    note:typeof body.note==="string"?body.note.slice(0,500):undefined,publishedAt:body.publishedAt?date.toISOString():undefined,createdAt:new Date().toISOString()
   });
   const id=randomUUID();c.records.write({records:[{lane:c.lane,key:prefix+id,expectedVersion:0,value:{id,name:record.platform+" "+record.date,value:record}}]});
   return {value:{metric:{id,...record}}};
  }
 }
 if(action==="credits"&&method==="GET"){
  const assets=await Promise.all(current.shots.filter(shot=>shot.visualAssetPath).map(async shot=>{
   const file=shot.visualAssetPath!,attribution=await assetAttribution(file),take=candidates().find(item=>item.localFile===file&&item.selected);
   const license=String(attribution?.license??"unknown");
   return {shotId:current.shots.indexOf(shot)+1,filePath:fileUrl(file),type:take?.type??"user_upload",provider:attribution?.provider??take?.provider??"local",
    sourceUrl:attribution?.sourceUrl??attribution?.pageUrl??attribution?.url??take?.sourceUrl,
    author:attribution?.creator??attribution?.author??"",license,licenseUrl:attribution?.licenseUrl??"",
    needsReview:!/^(CC0|pdm|Public domain|CC BY(?:-SA)? [0-9.]+|by|by-sa|cc0)$/i.test(license),
    attribution:attribution?String(attribution.title??"")+" — "+String(attribution.creator??attribution.author??"")+" — "+license:"用户提供素材，授权资料待补充"};
  }));
  const bgmMetadata=current.bgmFilePath?await assetAttribution(current.bgmFilePath):undefined;
  const bgm=current.bgmFilePath?{...bgmMetadata,filePath:fileUrl(current.bgmFilePath),license:String(bgmMetadata?.license??"unknown"),needsReview:!/^(CC0|pdm|Public domain|CC BY(?:-SA)? [0-9.]+|by|by-sa|cc0)$/i.test(String(bgmMetadata?.license??"unknown"))}:null;
  const manifest={projectId:c.id,projectName:current.title,generatedAt:new Date().toISOString(),assets,bgm,needsReview:assets.some(asset=>asset.needsReview)||bgm?.needsReview===true};
  if(url.searchParams.get("format")==="md"){
   const english=url.searchParams.get("lang")==="en";
   return {value:"# "+(english?"Asset credits":"素材授权清单")+" · "+current.title+"\n\n"+assets.map(asset=>"- "+asset.shotId+". "+(english&&asset.attribution==="用户提供素材，授权资料待补充"?"User supplied asset; rights documentation pending":asset.attribution)+(asset.needsReview?(english?" [Review required]":" [待核实授权]"):"")+(asset.sourceUrl?"\n  "+asset.sourceUrl:"")).join("\n")+(bgm?"\n\n"+(english?"Background music":"背景音乐")+" · "+bgm.license+(bgm.needsReview?(english?" [Review required]":" [待核实授权]"):""):"")+"\n",type:"text/markdown; charset=utf-8"};
  }
  return {value:manifest};
 }
 return undefined;
}

