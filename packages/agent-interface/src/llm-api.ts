import {assertScriptModel} from "@platform/contracts";
import {normalizeModelBaseUrl} from "@platform/contracts";
import path from "node:path";
import {z} from "zod";
import {GeneratedScriptSchema,ScriptGenerateRequestSchema,PublishMaterialSchema,type ProjectSnapshot,type ScenarioType} from "@platform/contracts";
import {loadGatewayConfig} from "../../cloud-gateway/src/config.js";
import {LocalOpenAiProvider} from "../../cloud-gateway/src/providers/local-openai-provider.js";
import {studioStateRoot} from "./studio-paths.js";
import {scriptRequest,applyGeneratedScript} from "./generated-script.js";
import {savedTimeline,assertProjectCopy} from "./project-timeline.js";
const styles:Record<string,string>={pain_point:"痛点种草",scene:"场景安利",scenario:"场景安利",comparison:"对比测评",story:"剧情故事",drama:"情景短剧",reversal:"反转剧场",interview:"街头采访",unboxing:"开箱测评",product_pov:"物品拟人",talking_head:"达人口播"};
const categories:Record<string,string>={beauty:"美妆护肤",food:"食品零食",home:"家居日用",fashion:"服饰鞋包",tech:"数码 3C",digital:"数码 3C","3c":"数码 3C"};
export function llmConnection(raw:any={}){
 const explicit=raw.llmConfig??raw;
 const config=loadGatewayConfig({stateDir:process.env.STUDIO_GATEWAY_STATE_ROOT??path.join(studioStateRoot(),"gateway")});
 if(explicit.baseUrl){
  const url=new URL(normalizeModelBaseUrl(z.string().url().parse(explicit.baseUrl)));
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error("LLM地址需为HTTP或HTTPS，密钥请单独填写");
  url.search="";url.hash="";url.pathname=url.pathname.replace(/\/chat\/completions\/?$/,"").replace(/\/+$/,"");
  if((!url.pathname||url.pathname==="/")&&url.hostname!=="api.deepseek.com")url.pathname=url.hostname==="openrouter.ai"?"/api/v1":"/v1";
  if(url.port==="11434"&&url.pathname==="/api")url.pathname="/v1";
  config.localOpenAiBaseUrl=url.href.replace(/\/$/,"");
  config.localOpenAiApiKey=typeof explicit.apiKey==="string"?explicit.apiKey:"";
 }
 if(typeof explicit.model==="string"&&explicit.model.trim())config.localFastScriptModel=config.localDefaultScriptModel=explicit.model.trim();
 return {provider:new LocalOpenAiProvider(config),config};
}
export async function listLlmModels(raw:any){
 const {provider}=llmConnection(raw);
 try{const models=await provider.listModels();return {ok:!!models.length,models:models.map(model=>model.id),...(!models.length?{error:"端点没有返回可用模型"}:{})};}
 catch(error){return {ok:false,models:[],error:(error as Error).message};}
}
export async function testLlmConnection(raw:any){
 const {provider,config}=llmConnection(raw);
 const model=raw.model??raw.llmConfig?.model;
 if(!model){const listed=await listLlmModels(raw);return {...listed,warning:listed.ok?"已读取模型列表，选择模型后可测试实际推理":undefined};}
 try{
  assertScriptModel(config.localOpenAiBaseUrl,model,config.localOpenAiApiKey);
  const response=await fetch(config.localOpenAiBaseUrl+"/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",...(config.localOpenAiApiKey?{Authorization:"Bearer "+config.localOpenAiApiKey}:{})},
   body:JSON.stringify({model,messages:[{role:"user",content:"Reply with OK."}],max_tokens:16,stream:false}),signal:AbortSignal.timeout(30000)});
  const data=await response.json() as any;
  if(!response.ok)return {ok:false,status:response.status,error:"模型测试返回HTTP "+response.status};
  return {ok:!!data.choices?.[0]?.message?.content,status:response.status,...(!data.choices?.[0]?.message?.content?{error:"模型未返回可用文本"}:{})};
 }catch(error){return {ok:false,error:(error as Error).message};}
}
export function directionForRequest(project:ProjectSnapshot,body:any,lane:ScenarioType){
 const topicStyles:Record<string,string>={knowledge:"知识科普",story:"情感故事",lifestyle:"生活方式",inspiration:"励志金句",travel:"旅行风光"};
 const category=body.category??body.productCategory,style=lane==="topic"?topicStyles[body.narrationStyle??"knowledge"]:styles[body.styleType??body.style]??body.styleType??body.style;
 const platform=body.platforms??body.platform??project.direction?.platform;
 if(Array.isArray(platform)&&(platform.length<1||platform.length>7||platform.some(value=>typeof value!=="string"||!value.trim())))throw new Error("平台列表需为1至7个有效平台名称");
 const mode=({product_closeup:"product",graphic_montage:"mixed",scene_demo:"scenario",live_presenter:"presenter"} as any)[body.videoMode]??(["product","mixed","scenario","presenter"].includes(body.videoMode)?body.videoMode:undefined);
 return {...project,direction:{...project.direction,category:categories[category]??category??project.direction?.category,
  style:style&&style!=="auto"?style:project.direction?.style??"痛点种草",hook:body.hook??project.direction?.hook,audience:body.targetAudience??body.audience??project.direction?.audience,priceRange:body.priceRange??project.direction?.priceRange,platform:Array.isArray(platform)?[...new Set(platform)].join("、"):platform,
  videoMode:mode??project.direction?.videoMode,
  requirements:typeof (body.customRequirements??body.requirements)==="string"?(body.customRequirements??body.requirements).slice(0,2000):project.direction?.requirements,locale:["zh","en"].includes(body.locale)?body.locale:project.direction?.locale,
  referenceStructure:body.referenceStructure??project.direction?.referenceStructure}} as ProjectSnapshot;
}
export async function generateScriptVariants(project:ProjectSnapshot,lane:ScenarioType,body:any){
 const {provider,config}=llmConnection(body),base=directionForRequest(project,body,lane);
 const count=z.number().int().min(1).max(5).parse(body.count??3);
 const duration=z.number().min(5).max(300).parse(body.targetDuration??body.duration??project.targetDurationSec??30);
 const variants:ProjectSnapshot[]=[];
 for(let index=0;index<count;index++){
  const request=ScriptGenerateRequestSchema.parse(scriptRequest({...base,targetDurationSec:duration,direction:{...base.direction,requirements:[base.direction?.requirements,"这是第 "+(index+1)+" 个版本，请在事实一致的前提下改变开场与叙述结构。"].filter(Boolean).join("\n")}},lane,config.localFastScriptModel,duration));
  const generated=await provider.generateStructuredScript(request);
  const next=applyGeneratedScript(base,lane,generated);next.targetDurationSec=duration;
  assertProjectCopy(next,savedTimeline(next,lane));variants.push(next);
 }
 return {variants,model:config.localFastScriptModel};
}
export function publicScript(snapshot:ProjectSnapshot,lane:ScenarioType,id:string,index:number,selected=false){
 const timeline=savedTimeline(snapshot,lane);
 return {id,title:String.fromCharCode(65+index),styleType:Object.entries(styles).find(([,name])=>name===snapshot.direction?.style)?.[0]??"custom",totalDuration:timeline.totalDurationSec,selected,
  shots:timeline.shots.map((shot,index)=>({...shot,shotId:index+1,timelineShotId:shot.shotId,voiceover:shot.narration,description:shot.description??shot.headline,duration:shot.durationSec,visualSource:shot.preserveOriginalPixels?"product_image":"ai_generate",camera:shot.camera,motion:shot.motionPreset,stockQuery:shot.stockQuery??"",transition:timeline.transitionMode??"cut"})),timeline};
}
export async function generatePublishPack(body:any){
 const {provider,config}=llmConnection(body);
 const productName=z.string().trim().min(1).max(300).parse(body.productName??body.title);
 const value=await provider.completeJson(
  "你是视频发布编辑，只使用用户提供的商品或主题事实，不添加价格、参数、销量、用户评价或功效承诺。按平台组织SEO关键词、标题和标签。只返回JSON：titles（三个标题）、hashtags（最多20个标签）、caption（一句发布说明）、coverText、description、interactionGuide、commentKit（pinned置顶问答、objections数组，每项q和a）。用户选英文时全部使用自然英文。",
  JSON.stringify({productName,productDescription:body.productDescription??body.transcript??"",category:body.category,platform:body.platform,locale:body.locale??"zh"}),config.localFastScriptModel);
 const parsed=z.object({titles:z.array(z.string().trim().min(1).max(300)).min(1).max(3),hashtags:z.array(z.string().max(100)).max(20),caption:z.string().max(2000),coverText:z.string().max(200).optional(),description:z.string().max(6000).optional(),interactionGuide:z.string().max(1000).optional(),commentKit:z.object({pinned:z.string().max(1000),objections:z.array(z.object({q:z.string().max(500),a:z.string().max(1000)})).max(3)}).optional()}).parse(value.value);
 const en=body.locale==="en",commentKit={pinned:parsed.commentKit?.pinned??(en?"What would you like to know about "+productName+"?":"关于"+productName+"，你最想了解什么？"),objections:parsed.commentKit?.objections??[],
  notice:en?"Product details, availability and price are subject to the current store information.":"商品信息、库存与价格以店铺当前页面为准。"};
 return {...parsed,commentKit,title:parsed.titles[0],description:parsed.description??parsed.caption,coverText:parsed.coverText??parsed.titles[0],interactionGuide:parsed.interactionGuide??commentKit.pinned};
}

