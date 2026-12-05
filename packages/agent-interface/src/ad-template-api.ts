import {randomUUID} from "node:crypto";
import {z} from "zod";
import {validateAdRecipe,BUILTIN_AD_RECIPES,CAMERA_PRESETS,LOOKS,type ScenarioType} from "@platform/contracts";
import {scanCommerceCompliance} from "../../engine-commerce/src/index.js";
import {SkuFactContractSchema} from "@platform/contracts";
import {StudioRecordStore} from "./project-store.js";
import {llmConnection} from "./llm-api.js";
function checked(raw:unknown){
 const result=validateAdRecipe(raw),t=result.template;
 const text=[t.name.zh,t.name.en,t.tagline.zh,t.tagline.en,t.scriptHint.zh,t.scriptHint.en??""].join(" ");
 const issues=scanCommerceCompliance(SkuFactContractSchema.parse({skuId:"template",brandName:"模板",productName:"模板",officialPriceText:"不涉及商品价格",verifiedNumbers:(text.match(/[0-9]+(?:[.][0-9]+)?/g)??[]),aigcDisclosureEnabled:true,golden3sHook:{headline:t.name.zh,narration:text},sellingPoints:[{key:"one",headline:"模板",narration:t.scriptHint.zh,specBadge:"模板配置"}],closingCta:{headline:"模板",narration:"查看详情"}})).issues.filter(issue=>issue.category==="ad_law_superlative"||issue.category==="fake_urgency");
 if(issues.length)throw Object.assign(new Error("模板含有未经支持的宣传承诺："+issues.map(issue=>issue.matchedToken).join("、")),{statusCode:422});
 return result;
}
export async function adTemplateApi(route:string,method:string|undefined,body:any,lane:ScenarioType,records:StudioRecordStore){
 if(route==="/api/ad-template/catalog"&&method==="GET")return {templates:BUILTIN_AD_RECIPES};
 if(route==="/api/ad-template/generate"&&method==="POST"){
  const name=z.string().trim().min(1).max(300).parse(body.productName);
  const {provider,config}=llmConnection(body);
  const completion=await provider.completeJson(
   "为商品设计一份纯数据视频制作配方。只能使用下方列出的标识，严禁返回代码、可执行表达式、未提供的功效或宣传承诺。只返回JSON对象：name和tagline各包含zh/en，group，goodFor，styleType，videoMode，look，cameraPlan，compose，scriptHint:{zh}。"+
   "styleType: pain-point,scenario,comparison,story,drama,reversal,interview,unboxing,product_pov,talking_head；videoMode:product_closeup,graphic_montage,scene_demo,live_presenter；group:product_show,presenter,story,lifestyle,promo,creative；"+
   "cameraPlan仅使用hook,pain_point,product_reveal,demo,social_proof,cta键；值从"+CAMERA_PRESETS.map(p=>p.id).join(",")+"选择；look从"+LOOKS.map(l=>l.id).join(",")+"选择。"+
   "compose:{captionPreset:standard|bold|minimal|karaoke,bgm:none|upbeat|chill|energetic|emotional,bgmDuck:true,quality:fast|standard|hd,productCard:true}；goodFor:beauty|food|home|fashion|digital。",
   JSON.stringify({productName:name,category:body.category,sellingPoints:body.sellingPoints??body.productDescription}),config.localFastScriptModel);
  return checked(completion.value);
 }
 if(route!=="/api/ad-template/mine")return undefined;
 const prefix=lane+"/library/ad-recipes/";
 const rows=()=>records.list({lane,prefix}).filter(row=>!row.deleted).map(row=>({...row.value.value,id:row.value.id,source:row.value.source??row.value.value.source})).reverse();
 if(method==="GET")return {templates:rows()};
 if(method==="DELETE"){
  const id=z.string().min(1).parse(body.id),row=records.get({lane,key:prefix+id});if(!row||row.deleted)throw Object.assign(new Error("模板不存在"),{statusCode:404});
  records.remove({lane,key:prefix+id});return {success:true};
 }
 if(method==="POST"||method==="PUT"){
  let input:any[]=[],source=body.source==="edit"?"edit":"ai";
  if(typeof body.share==="string"){
   if(Buffer.byteLength(body.share)>2*1024*1024)throw new Error("模板分享文件过大");
   const envelope=JSON.parse(body.share);
   if(!["clipforge-ad-template","clipforge-ad-template-pack","studio-ad-template","studio-ad-template-pack"].includes(envelope.kind)||envelope.version!==1)throw Object.assign(new Error("不支持的模板分享格式或版本"),{statusCode:422});
   input=envelope.templates??[envelope.template];source="import";
  }else input=[body.template];
  if(!Array.isArray(input)||!input.length||input.length>1000||(method==="PUT"&&input.length!==1))throw new Error("单次支持1–1000个模板");
  const parsed=input.map(checked),warnings=parsed.flatMap(item=>item.warnings);
  const writes=parsed.map(item=>{
   const id=method==="PUT"?z.string().min(1).parse(body.id):randomUUID(),key=prefix+id,previous=records.get({lane,key});
   if(method==="PUT"&&(!previous||previous.deleted))throw Object.assign(new Error("模板不存在"),{statusCode:404});
   const origin=method==="PUT"?(previous!.value.source??previous!.value.value.source):source;
   const value={...item.template,id,source:origin};return {lane,key,expectedVersion:previous?.version??0,value:{id,name:value.name.zh,source:origin,value}};
  });
  records.write({records:writes},{maxRecords:1000});
  const templates=writes.map(row=>({...row.value.value,source:row.value.source}));
  return {template:templates[0],templates,...(warnings.length?{warnings}:{})};
 }
 return undefined;
}

