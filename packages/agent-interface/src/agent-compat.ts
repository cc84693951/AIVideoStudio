import {callStudioApi} from "./api-call.js";
import {validateInput} from "./media-provider.js";
type Api=(request:{path:string;method?:"GET"|"POST"|"PATCH"|"PUT"|"DELETE";body?:any})=>Promise<any>;
const str={type:"string"},num={type:"number"},bool={type:"boolean"};
const enumeration=(...values:string[])=>({type:"string",enum:values});
const composition={scriptId:str,projectId:str,autoFillStock:bool,footage:enumeration("auto","image","video"),wait:bool,voice:str,aspectRatio:enumeration("9:16","16:9","1:1"),quality:enumeration("fast","standard","hd"),bgm:bool,karaoke:bool,captionPreset:enumeration("standard","bold","minimal","karaoke"),productCard:bool,bgmMood:enumeration("upbeat","chill","energetic","emotional"),bgmDuck:bool,bgmVolume:{type:"number",minimum:.05,maximum:.4},audioStems:bool,aiDisclosure:bool,ctaText:str};
const {projectId:_projectId,scriptId:_scriptId,autoFillStock:_autoFill,...createComposition}=composition;
const topic={topic:{type:"string",minLength:1,maxLength:3000},narrationStyle:enumeration("knowledge","story","lifestyle","inspiration","travel"),durationSec:{type:"number",minimum:1,maximum:300}};
const plan={type:"object",additionalProperties:true};
const project={projectId:{type:"string",minLength:1}};
const media={...project,mediaId:{type:"string",minLength:1}};
const definitions:[string,string,Record<string,any>,string[]][]=[
 ["create_video","Create a topic project, generate script, fill footage and compose.",{...createComposition,...topic},["topic"]],
 ["ingest_product","Read a product URL and optionally create an editable project.",{url:str,createProject:bool},["url"]],
 ["product_script","Create a commerce project from supplied product page facts.",{url:str,styleType:enumeration("pain_point","scene","comparison","story","drama","reversal","interview","unboxing","product_pov","talking_head","auto"),durationSec:num,category:enumeration("beauty","food","home","fashion","tech","other")},["url"]],
 ["generate_script","Generate a topic script with an editable project receipt.",topic,["topic"]],
 ["search_stock","Search licensed stock by text and media type.",{query:str,mediaType:enumeration("image","video","audio"),limit:num},["query"]],
 ["list_projects","List saved commerce and topic projects.",{},[]],
 ["compose","Compose a selected project script with explicit render settings.",composition,["projectId"]],
 ["update_shots","Update supplied narration, visual descriptions and camera directions.",{...project,scriptId:str,shots:{type:"array",minItems:1,items:{type:"object",required:["shotId"],properties:{shotId:num,voiceover:str,description:str,camera:str}}}},["projectId","shots"]],
 ["list_voices","List available free multilingual speech voices.",{},[]],
 ["get_video","Read an existing composition without starting a render.",{...project,compositionId:str},["projectId"]],
 ["trends","Read current topic trend sources.",{geo:str},[]],
 ["import_script","Import supplied narration as editable project shots.",{...project,script:str,title:str},["projectId","script"]],
 ["dub","Translate the selected project script into another language.",{...project,targetLang:str},["projectId","targetLang"]],
 ["cover","Create a cover from an existing composition.",{...project,title:str,position:enumeration("center","lower","upper"),frameAt:num},["projectId","title"]],
 ["shop_qr","Create a product link QR image.",{...project,url:str,platform:str,size:num},["projectId"]],
 ["end_card","Burn a purchase QR into the final seconds and save a separate video.",{...project,url:str,platform:str,force:bool,seconds:num,ctaText:str},["projectId"]],
 ["export_platform","Export or preview a selected composition with framing.",{...project,platform:enumeration("douyin","kuaishou","xiaohongshu","shipinhao","tiktok","reels","shorts"),compositionId:str,framing:{type:"object",properties:{mode:enumeration("blur","fit","crop"),positionX:{type:"number",minimum:0,maximum:1},positionY:{type:"number",minimum:0,maximum:1}}},preview:bool,previewTime:num},["projectId","platform"]],
 ["qc","Inspect a selected composition for quality issues.",{...project,compositionId:str},["projectId"]],
 ["master","Analyze first; only explicit apply creates a separate master.",{...project,compositionId:str,apply:bool,normalizeAudio:bool,deflicker:bool,label:str,wait:bool},["projectId"]],
 ["gate","Check readiness of a selected composition.",{...project,compositionId:str,strict:bool},["projectId"]],
 ["credits","Read attribution and license records.",project,["projectId"]],
 ["native_feel","Create a separate native camera treatment.",{...project,strength:enumeration("subtle","medium"),seed:num,grain:bool,vignette:bool},["projectId"]],
 ["preview_gif","Create a GIF preview from an existing composition.",{...project,startSec:num,durationSec:num,width:num},["projectId"]],
 ["contact_sheet","Create a timestamped storyboard contact sheet.",{...project,frames:num,thumbWidth:num,mode:enumeration("smart","even"),proxy:bool},["projectId"]],
 ["export_subtitle","Read current SRT or VTT subtitles.",{...project,format:enumeration("srt","vtt")},["projectId"]],
 ["find_clips","Find excerpts in an existing transcript without rendering.",{...media,query:str,targetSeconds:num,limit:num},["projectId","mediaId"]],
 ["transcript_inspect","Read paged words, stable IDs and the current edit revision.",{...media,offset:num,limit:num},["projectId","mediaId"]],
 ["transcript_edit","Preview by default; apply only the supplied edit operation.",{...media,baseRevision:num,operationId:str,plan,apply:bool},["projectId","mediaId","baseRevision","plan"]],
 ["timeline_export","Export an editable timeline without rendering or modifying the source.",{...media,format:enumeration("otio","edl","csv"),revision:num,plan},["projectId","mediaId","plan"]],
 ["carousel","Create separate image cards for the selected script.",{...project,width:num,height:num,theme:enumeration("night","warm","mint","mono","rose")},["projectId"]],
];
export const AGENT_COMPAT_TOOLS=definitions.map(([name,description,properties,required])=>({name:"clipforge_"+name,description,inputSchema:{type:"object",properties,required,additionalProperties:false}}));
const encode=encodeURIComponent;
const llm=()=>({baseUrl:process.env.STUDIO_LLM_BASE_URL??process.env.CLIPFORGE_LLM_BASE_URL,apiKey:process.env.STUDIO_LLM_API_KEY??process.env.CLIPFORGE_LLM_API_KEY,model:process.env.STUDIO_LLM_MODEL??process.env.CLIPFORGE_LLM_MODEL});
export async function invokeAgentCompatibility(name:string,args:any={},api:Api=callStudioApi):Promise<any>{
 const definition=AGENT_COMPAT_TOOLS.find(item=>item.name===name);if(!definition)throw new Error("未知兼容工具："+name);
 validateInput(args,definition.inputSchema,definition.inputSchema);
 const command=name.slice("clipforge_".length),route="/api/project/"+encode(args.projectId??"");
 const post=(path:string,body:any)=>api({path,method:"POST",body});
 if(command==="list_projects")return [...await api({path:"/api/project?lane=commerce"}),...await api({path:"/api/project?lane=topic"})];
 if(command==="list_voices")return api({path:"/api/tts/free"});
 if(command==="search_stock")return post("/api/stock/search",{query:args.query,type:args.mediaType??"image",limit:args.limit,source:"all"});
 if(command==="trends")return api({path:"/api/trends?geo="+encode(args.geo??"US")});
 if(command==="generate_script"||command==="create_video"){
  const generated=await post("/api/topic/script",{topic:args.topic,narrationStyle:args.narrationStyle,targetDuration:args.durationSec??25,count:1,llmConfig:llm()});
  if(command==="generate_script")return generated;
  await post("/api/project/"+encode(generated.projectId)+"/script-judge",{scriptId:"current",autoApply:true,llmConfig:llm()});
  const options={...args,projectId:generated.projectId};delete options.topic;delete options.narrationStyle;delete options.durationSec;
  return invokeAgentCompatibility("clipforge_compose",options,api);
 }
 if(command==="ingest_product"||command==="product_script"){
  const result=await post("/api/ingest/product",{url:args.url}),product=result.product??result;
  if(command==="ingest_product"&&args.createProject!==true)return result;
  const project=await post("/api/project",{productName:product.productName??product.title,productDescription:product.productDescription??product.description,brandName:product.brandName,price:product.priceText,images:product.productImages??product.images,verifiedNumbers:product.verifiedNumbers,shopUrl:args.url});
  if(command==="ingest_product")return {product,project};
  return post("/api/llm/script",{projectId:project.id,styleType:args.styleType,productCategory:args.category,targetDuration:args.durationSec??30,count:1,llmConfig:llm()});
 }
 if(command==="get_video"){
  const records=await api({path:route+"/compositions"});return args.compositionId?records.find((item:any)=>item.id===args.compositionId)??{status:"missing",compositionId:args.compositionId}:records[0]??{status:"not_composed",projectId:args.projectId};
 }
 if(command==="compose"){
  if(args.autoFillStock!==false)await post(route+"/stock-fill",{preferredType:args.footage??"auto",provider:"all"});
  return post(route+"/compose",args);
 }
 if(command==="update_shots")return api({path:route+"/scripts",method:"PATCH",body:{scriptId:args.scriptId,shotTexts:args.shots.map((shot:any)=>({shotId:shot.shotId,narration:shot.voiceover,description:shot.description,camera:shot.camera}))}});
 if(command==="transcript_inspect")return api({path:route+"/media/"+encode(args.mediaId)+"/edit?offset="+(args.offset??0)+"&limit="+(args.limit??500)});
 if(command==="find_clips")return api({path:route+"/media/"+encode(args.mediaId)+"/clips?query="+encode(args.query??"")+"&targetSeconds="+(args.targetSeconds??30)+"&limit="+(args.limit??6)});
 if(command==="transcript_edit")return post(route+"/media/"+encode(args.mediaId)+"/edit",{action:args.apply===true?"apply":"preview",baseRevision:args.baseRevision,operationId:args.operationId,plan:args.plan});
 if(command==="timeline_export")return post(route+"/media/"+encode(args.mediaId)+"/timeline",{...args,inline:true});
 if(command==="export_subtitle")return api({path:route+"/subtitle?format="+(args.format??"srt")});
 if(command==="credits")return api({path:route+"/credits"});

 const actions:Record<string,string>={import_script:"import-script",dub:"dub",cover:"cover",shop_qr:"shop-qr",end_card:"end-card",export_platform:"export-platform",qc:"qc",master:"mastering",gate:"gate",native_feel:"native-feel",preview_gif:"preview-gif",contact_sheet:"contact-sheet",carousel:"carousel"};
 if(command==="gate"){try{return await post(route+"/gate",args);}catch(error){if((error as any).statusCode===409&&(error as any).result)return (error as any).result;throw error;}}
 const action=actions[command];if(!action)throw new Error("工具尚未实现："+command);
 return post(route+"/"+action,{...args,...(command==="native_feel"&&args.strength==="subtle"?{strength:"light"}:{})});
}
