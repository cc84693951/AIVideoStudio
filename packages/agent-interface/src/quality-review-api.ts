import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";
import {ProjectSnapshotSchema,type ProjectSnapshot,type ScenarioType,type TimelineSpec} from "@platform/contracts";
import {llmConnection} from "./llm-api.js";
import {previewLocalMedia} from "./media-preview.js";
import {analyzeLocalMedia} from "./media-edit.js";
import {savedTimeline,assertProjectCopy,shotEditKey} from "./project-timeline.js";
const dimensionIds=["visual-fidelity","temporal-coherence","shot-alignment","subject-fidelity","action-binding","continuity","text-integrity"] as const;
const evidence=z.object({time:z.number().nonnegative().optional(),observation:z.string().max(2000),severity:z.enum(["positive","warning","critical"])});
const reportSchema=z.object({version:z.literal(1).default(1),summary:z.string().min(1).max(3000),overall:z.number().min(0).max(100),confidence:z.number().min(0).max(1),verdict:z.enum(["accept","review","reject"]),
 dimensions:z.array(z.object({id:z.enum(dimensionIds),score:z.number().min(0).max(100),confidence:z.number().min(0).max(1),summary:z.string().max(2000),evidence:z.array(evidence).max(20).default([])})).min(1).max(7),
 issues:z.array(z.object({code:z.string().max(100),dimension:z.enum(dimensionIds),severity:z.enum(["warning","critical"]),summary:z.string().max(2000),suggestedFix:z.string().max(2000),time:z.number().nonnegative().optional()})).max(30).default([])});
type Context={id:string;lane:ScenarioType;snapshot:ProjectSnapshot;timeline:()=>TimelineSpec;get:(kind:string,id?:string)=>any;put:(kind:string,value:any,id?:string)=>any;entries:(kind:string)=>any[];update?:(snapshot:ProjectSnapshot)=>unknown};
const disposition=(review:any)=>{
 const decision=review.humanDecision??review.report.verdict;
 return {action:decision==="accepted"||decision==="accept"?"accept":decision==="rejected"||decision==="reject"?"regenerate":"manual-review",paid:decision==="rejected"||decision==="reject",automatic:false,reason:review.humanDecision?"用户明确作出评审决定":review.report.summary};
};
export async function qualityReviewApi(action:string,method:string|undefined,body:any,c:Context){
 if(action==="quality"){
  const timeline=c.timeline(),scriptId=c.get("metadata")?.selectedScriptId??"current";
  const assets=c.entries("assets").filter(asset=>asset.scriptId===scriptId&&asset.type==="ai_generated").map(asset=>({...asset,selected:timeline.shots.some(shot=>shot.shotId===asset.timelineShotId&&shot.visualAssetPath===asset.localFile)}));
  const reviews=c.entries("quality-reviews").sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),latest=new Map<string,any>();
  for(const review of reviews)if(!latest.has(review.assetId))latest.set(review.assetId,review);
  if(method==="GET"){
   const stats=new Map<string,{reviews:number;overall:number;rejected:number}>();
   for(const asset of assets){const review=latest.get(asset.id);if(!review)continue;const model=asset.model??"unknown",row=stats.get(model)??{reviews:0,overall:0,rejected:0};row.reviews++;row.overall+=review.report.overall;if(review.disposition.action==="regenerate")row.rejected++;stats.set(model,row);}
   return {candidates:assets.map(asset=>({...asset,latestReview:latest.get(asset.id)??null})),reviewCount:reviews.length,modelStats:[...stats].map(([model,row])=>({model,reviews:row.reviews,averageOverall:Math.round(row.overall/row.reviews),rejectionRate:row.rejected/row.reviews}))};
  }
  if(method==="PATCH"){
   const review=reviews.find(review=>review.id===body.reviewId);if(!review)throw Object.assign(new Error("评审记录不存在"),{statusCode:404});
   const humanDecision=z.enum(["accepted","rejected"]).parse(body.decision),next={...review,humanDecision,updatedAt:new Date().toISOString()};next.disposition=disposition(next);c.put("quality-reviews",next,next.id);return next;
  }
  if(method==="POST"){
   const asset=assets.find(asset=>asset.id===body.assetId);if(!asset)throw Object.assign(new Error("当前脚本中没有这个AI素材候选"),{statusCode:404});
   const shot=timeline.shots.find(s=>s.shotId===asset.timelineShotId);if(!shot)throw new Error("素材对应的分镜不存在");
   const isVideo=/\.(mp4|webm|mov|mkv)$/i.test(asset.localFile),metadata=await analyzeLocalMedia({file:asset.localFile});
   const duration=isVideo?metadata.duration:0;
   const contract={version:1,shotId:timeline.shots.indexOf(shot)+1,shotType:shot.role,mediaType:isVideo?"video":"image",targetDuration:shot.durationSec,description:shot.description??shot.headline,prompt:asset.prompt??"",camera:shot.camera?.presets.join("+")??"",voiceover:shot.narration,
    anchors:{character:c.snapshot.direction?.presenter?[c.snapshot.direction.presenter.appearance]:[],product:c.snapshot.sku?[c.snapshot.sku.productName]:[],wardrobe:[],environment:[],lighting:[],forbiddenChanges:shot.preserveOriginalPixels?["保持原商品形状、结构、商标与颜色"]:[]},
    referenceRoles:["generated-output"],dimensions:dimensionIds.map((id,index)=>({id,weight:[20,15,20,20,10,10,5][index],required:id!=="temporal-coherence"||isVideo,criteria:[id==="subject-fidelity"?"与原始商品或人物参考一致":id==="shot-alignment"?"与画面动作描述一致":id==="text-integrity"?"文字、商标与标注保持准确":"没有可见异常"]}))};
   const content:({type:"text";text:string}|{type:"image_url";image_url:{url:string}})[]=[{type:"text",text:JSON.stringify({contract,scope:isVideo?"仅提供三个采样帧，不能据此保证帧间运动质量":"静态输出图像",duration})}];
   for(const time of isVideo?[0,duration*.5,Math.max(0,duration-.1)]:[0])content.push({type:"image_url",image_url:{url:(await previewLocalMedia({file:asset.localFile,time:Math.min(7200,time)})).image}});
   const product=c.snapshot.sku?.images?.[0]?.file??c.snapshot.sku?.heroAlphaPngPath;
   if(product){content.push({type:"text",text:"以下是原始商品参考图"});content.push({type:"image_url",image_url:{url:(await previewLocalMedia({file:product})).image}});contract.referenceRoles.push("product-reference");}
   const {provider,config}=llmConnection(body),model=body.llmConfig?.visionModel??config.localFastScriptModel;
   const completion=await provider.completeJson("你是画面质检员。根据提供的真实图像证据评估，不把描述当成已经发生的事实。对采样帧以外的时间和无法看清的文字明确保留判断，降低confidence。只返回JSON：version:1,summary,overall(0-100),confidence(0-1),verdict:accept|review|reject,dimensions数组，每项id,score,confidence,summary,evidence数组，每项observation,severity:positive|warning|critical,time可选；issues数组，每项code,dimension,severity:warning|critical,summary,suggestedFix,time可选。覆盖contract中的所有维度。",content,model);
   const report=reportSchema.parse(completion.value);
   if(new Set(report.dimensions.map(d=>d.id)).size!==report.dimensions.length)throw new Error("质量报告含重复维度");
   const missing=contract.dimensions.filter(d=>d.required&&!report.dimensions.some(score=>score.id===d.id));
   if(missing.length||report.confidence<.6)report.verdict="review";
   if(isVideo){for(const score of report.dimensions)if(score.id==="temporal-coherence")score.confidence=Math.min(.5,score.confidence);}
   const now=new Date().toISOString(),review:any={id:randomUUID(),assetId:asset.id,shotId:asset.shotId,contract,report:{...report,evaluatedAt:now},verdict:report.verdict,evaluatorModel:completion.modelUsed,humanDecision:null,createdAt:now,updatedAt:now,limitations:isVideo?["视频评审基于三个采样帧；完整运动质量仍需播放复核"]:[]};
   review.disposition=disposition(review);c.put("quality-reviews",review,review.id);return review;
  }
 }
 if(action==="script-judge"){
  if(method==="GET")return {latest:c.snapshot.scriptReview??null};
  if(method==="POST"){
   if(body.autoApply===true){
    if(body.scriptId&&body.scriptId!=="current"&&body.scriptId!==c.get("metadata")?.selectedScriptId)throw new Error("自动制作仅处理当前脚本");
    const next=await reviewScriptForAutomation(c.snapshot,c.lane,body);
    if(next!==c.snapshot){
     const review=next.scriptReview as any;
     if(review.applied?.length)c.put("scripts",c.snapshot,"before-judge-"+review.sourceDigest);
     if(!c.update)throw new Error("当前入口不能保存脚本评审");
     c.update(next);
    }
    return {latest:next.scriptReview??null,script:savedTimeline(next,c.lane)};
   }
   const id=z.string().min(1).parse(body.scriptId),active=c.get("metadata")?.selectedScriptId??"current";
   const raw=id==="current"||id===active?c.snapshot:c.get("scripts",id);
   if(!raw)throw Object.assign(new Error("脚本不存在"),{statusCode:404});
   return judgeScriptSnapshot(ProjectSnapshotSchema.parse(raw.project??raw),c.lane,body);
  }
 }

 return undefined;
}


export async function judgeScriptSnapshot(snapshot:ProjectSnapshot,lane:ScenarioType,body:any={}){
 const timeline=savedTimeline(snapshot,lane);
  const {provider,config}=llmConnection(body);
  const completion=await provider.completeJson("从五个角度审阅脚本：pace节奏、voice自然口语、idea创意、structure叙事结构、visual可见动作。问题必须引用原文片段并指出具体镜头。建议修改保留原意、所有参数数字和单位，字数变化不超过20%；不得新增功效、评价或产品事实。仅输出JSON：verdicts:[{judge,issues:[{shotId,quote:逐字引用当前镜头原句片段,issue:具体问题,tier:invariant|default|taste}]}],rewrites:[{shotId,voiceover,tier}],descriptionRewrites:[{shotId,description,tier}],summary。必须返回五位不同judge的完整报告。每条问题必须提供shotId与原文quote；不得把没有出现的句子当作原文。反转风格核对铺垫与反转是否成立；对话风格核对动作动词、说话者交换后是否仍可分辨。所有改写仅作建议，不自动应用。",
   JSON.stringify({style:snapshot.direction?.style,shots:timeline.shots.map((shot,index)=>({shotId:index+1,voiceover:shot.narration,description:shot.description??shot.headline}))}),config.localFastScriptModel);
  const tier=z.string().transform(value=>["invariant","default","taste"].includes(value)?value:"taste");
  const report=z.object({verdicts:z.array(z.object({judge:z.enum(["pace","voice","idea","structure","visual"]),issues:z.array(z.object({shotId:z.number().int().positive().optional(),quote:z.string().max(3000).optional(),issue:z.string().max(3000),tier:tier.default("taste")})).max(100)})).max(5),
   rewrites:z.array(z.object({shotId:z.number().int().positive(),voiceover:z.string().min(1).max(3000),tier:tier.default("taste")})).max(100).default([]),
   descriptionRewrites:z.array(z.object({shotId:z.number().int().positive(),description:z.string().min(1).max(2000),tier:tier.default("taste")})).max(100).default([]),summary:z.string().max(3000).optional()}).parse(completion.value);
  const rejectedRewrites:{shotId:number;reason:string}[]=[];
  const factTokens=(text:string)=>(text.match(/[0-9]+(?:[.][0-9]+)?(?:\s*(?:GB|MB|TB|mAh|mW|kW|W|Hz|fps|cm|mm|kg|g|ml|L|元|英寸|分钟|小时|%))?/gi)??[]).map(token=>token.replace(/\s/g,"").toLowerCase()).sort().join("|");
  report.rewrites=report.rewrites.filter(rewrite=>{
   const shot=timeline.shots[rewrite.shotId-1];if(!shot)return false;
   const length=Array.from(shot.narration).length;
   if(factTokens(shot.narration)!==factTokens(rewrite.voiceover)||Math.abs(Array.from(rewrite.voiceover).length-length)>Math.max(2,Math.ceil(length*.2))){rejectedRewrites.push({shotId:rewrite.shotId,reason:"改写改变事实标记或长度超限"});return false;}
   try{assertProjectCopy(snapshot,{...timeline,shots:timeline.shots.map((s,index)=>index===rewrite.shotId-1?{...s,narration:rewrite.voiceover}:s)});return true;}catch{rejectedRewrites.push({shotId:rewrite.shotId,reason:"改写未通过当前事实和宣传检查"});return false;}
  });
  report.descriptionRewrites=report.descriptionRewrites.filter(rewrite=>{
   if(!timeline.shots[rewrite.shotId-1])return false;
   try{assertProjectCopy(snapshot,{...timeline,shots:timeline.shots.map((s,index)=>index===rewrite.shotId-1?{...s,narration:s.narration+" "+rewrite.description}:s)});return true;}catch{return false;}
  });
  return {...report,rejectedRewrites,modelUsed:completion.modelUsed};
}

const judgeIds=["pace","voice","idea","structure","visual"];
export function scriptReviewDigest(snapshot:ProjectSnapshot,lane:ScenarioType){
 const timeline=savedTimeline(snapshot,lane);
 return createHash("sha256").update(JSON.stringify({lane,direction:snapshot.direction,sku:snapshot.sku,topic:snapshot.topic,variant:timeline.variantId,shots:timeline.shots.map(shot=>({id:shot.shotId,narration:shot.narration,description:shot.description??shot.headline,role:shot.role,duration:shot.durationSec,camera:shot.camera}))},(_key,item)=>item&&typeof item==="object"&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item)).digest("hex");
}
export async function reviewScriptForAutomation(snapshot:ProjectSnapshot,lane:ScenarioType,body:any={}){
 const sourceDigest=scriptReviewDigest(snapshot,lane),previous=snapshot.scriptReview as any;
 if(previous?.resultDigest===sourceDigest)return snapshot;
 const review:any={version:1,sourceDigest,resultDigest:sourceDigest,createdAt:new Date().toISOString(),status:"skipped",applied:[],rejected:[]};
 try{
  const envConfig={baseUrl:process.env.STUDIO_LLM_BASE_URL??process.env.CLIPFORGE_LLM_BASE_URL,apiKey:process.env.STUDIO_LLM_API_KEY??process.env.CLIPFORGE_LLM_API_KEY,model:process.env.STUDIO_LLM_MODEL??process.env.CLIPFORGE_LLM_MODEL};
  const options={...body,llmConfig:body.llmConfig??(envConfig.baseUrl?envConfig:undefined)};
  const {config}=llmConnection(options);
  if(!config.localOpenAiBaseUrl||!config.localFastScriptModel){review.reason="未配置脚本模型";return {...snapshot,scriptReview:review};}
  const report=await judgeScriptSnapshot(snapshot,lane,options);review.report=report;review.status="reviewed";
  if(judgeIds.some(id=>!report.verdicts.some(verdict=>verdict.judge===id))||new Set(report.verdicts.map(verdict=>verdict.judge)).size!==5){review.status="incomplete";review.reason="五位判官报告不完整，保留原稿";return {...snapshot,scriptReview:review};}
  const timeline=savedTimeline(snapshot,lane),original=timeline.shots.map(shot=>({shotId:shot.shotId,narration:shot.narration,description:shot.description??shot.headline}));
  const grounded=report.verdicts.flatMap(verdict=>verdict.issues.map(issue=>({...issue,judge:verdict.judge}))).filter(issue=>{
   if(!issue.shotId||!issue.quote?.trim()||Array.from(issue.quote.trim()).length<2||!["invariant","default"].includes(issue.tier))return false;
   const shot=original[issue.shotId-1];return !!shot&&(shot.narration.includes(issue.quote)||shot.description.includes(issue.quote));
  });
  let next={...snapshot,edits:{...snapshot.edits}};
  for(const [field,rewrites] of [["narration",report.rewrites],["description",report.descriptionRewrites]] as const){
   for(const rewrite of rewrites){
    const index=rewrite.shotId-1,shot=timeline.shots[index],replacement="voiceover" in rewrite?rewrite.voiceover:rewrite.description;
    if(!shot||!["invariant","default"].includes(rewrite.tier))continue;
    const before=field==="narration"?shot.narration:shot.description??shot.headline;
    if(!grounded.some(issue=>issue.shotId===rewrite.shotId&&issue.tier===rewrite.tier&&before.includes(issue.quote!)&&(field!=="description"||issue.judge==="visual"))){review.rejected.push({shotId:rewrite.shotId,field,reason:"缺少同镜同级别的原文引用"});continue;}
    if(review.applied.some((item:any)=>item.shotId===rewrite.shotId&&item.field===field)){review.rejected.push({shotId:rewrite.shotId,field,reason:"同一字段有重复改写"});continue;}
    const facts=(text:string)=>(text.match(/[0-9]+(?:[.][0-9]+)?(?:\s*(?:GB|MB|TB|mAh|mW|kW|W|Hz|fps|cm|mm|kg|g|ml|L|元|英寸|分钟|小时|%))?/gi)??[]).map(token=>token.replace(/\s/g,"").toLowerCase()).sort().join("|");
    if(facts(before)!==facts(replacement)){review.rejected.push({shotId:rewrite.shotId,field,reason:"数字或单位发生变化"});continue;}
    const editKey=shotEditKey(lane,timeline,shot.shotId,Boolean(snapshot.timelineOverride));
    const candidate={...next,edits:{...next.edits,[editKey]:{...next.edits[editKey],[field]:replacement}}};
    try{assertProjectCopy(candidate,savedTimeline(candidate,lane));next=candidate;review.applied.push({shotId:rewrite.shotId,timelineShotId:shot.shotId,field,before,after:replacement,tier:rewrite.tier});}catch{review.rejected.push({shotId:rewrite.shotId,field,reason:"改写未通过当前事实检查"});}
   }
  }
  review.originalShots=original;review.resultDigest=scriptReviewDigest(next,lane);
  return {...next,scriptReview:review};
 }catch(error){
  review.status="unavailable";review.reason="脚本评审暂不可用，沿用原稿";
  return {...snapshot,scriptReview:review};
 }
}
