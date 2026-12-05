import {alibabaMediaPlan} from "./alibaba-media-plan.js";
import {validateOpenAiImageInput} from "./openai-image-input.js";
import {validateArkVideoInput} from "./ark-video-input.js";
import {validateSiliconFlowVideoInput} from "./siliconflow-video-input.js";
import {validateSiliconFlowImageInput} from "./siliconflow-image-input.js";
import {captureProviderResponse} from "./provider-response-cache.js";
import {createHash} from "node:crypto";
import {readFile,stat} from "node:fs/promises";
import path from "node:path";
import {registeredStudioAsset,registeredStudioOutput} from "./output-registry.js";

export const MEDIA_PROVIDERS=["atlas-cloud","fal-ai","replicate","volcengine","alibaba","siliconflow","openai","pollinations","ollama"] as const;
export type MediaProvider=typeof MEDIA_PROVIDERS[number];
export type Connection={provider:MediaProvider;apiKey:string;baseUrl:string};
export type MediaPlan={provider:MediaProvider;model:string;kind:"image"|"video";mode:string;prompt:string;input:any;endpoint:string;schema?:any;schemaDocument?:any;warnings?:string[];async?:boolean};
export type RemoteTask={taskId?:string;status:"pending"|"processing"|"completed"|"failed"|"cancelled";resultUrls:string[];pollUrl?:string;resultUrl?:string;error?:string;seed?:number};
const defaults:Record<MediaProvider,string>={"atlas-cloud":"https://api.atlascloud.ai","fal-ai":"https://queue.fal.run",replicate:"https://api.replicate.com/v1","volcengine":"https://ark.cn-beijing.volces.com/api/v3","alibaba":"https://dashscope.aliyuncs.com/api/v1",siliconflow:"https://api.siliconflow.cn/v1",openai:"https://api.openai.com/v1",pollinations:"https://gen.pollinations.ai",ollama:"http://127.0.0.1:11434"};
export class ProviderHttpError extends Error{constructor(message:string,readonly statusCode:number,readonly definitive=false){super(message);}}
export function mediaConnection(raw:any):Connection{
 const inputProvider=raw.provider??raw.name;
 const provider=({atlascloud:"atlas-cloud",fal:"fal-ai",ark:"volcengine",aliyun:"alibaba"} as Record<string,string>)[inputProvider]??inputProvider;
 if(!(MEDIA_PROVIDERS as readonly string[]).includes(provider))throw new Error("不支持的媒体平台："+String(provider));
 const url=new URL(raw.baseUrl||defaults[provider as MediaProvider]);
 if((url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname)))||url.username||url.password||url.search||url.hash)throw new Error("平台地址需为HTTPS或本机HTTP，且不得包含密钥或查询参数");
 let baseUrl=url.href.replace(/\/+$/,"");
 if(provider==="openai"&&!url.pathname.replace(/\//g,""))baseUrl+="/v1";
 if(provider==="replicate"&&!url.pathname.replace(/\//g,""))baseUrl+="/v1";
 if(provider==="volcengine"&&!url.pathname.replace(/\//g,""))baseUrl+="/api/v3";
 if(provider==="alibaba"&&!url.pathname.replace(/\//g,""))baseUrl+="/api/v1";
 if(provider==="siliconflow"&&!url.pathname.replace(/\//g,""))baseUrl+="/v1";
 const apiKey=typeof raw.apiKey==="string"?raw.apiKey.trim():"";
 if(apiKey.length>4096||/[\r\n]/.test(apiKey))throw new Error("API Key格式无效");
 if(!apiKey&&provider!=="pollinations"&&provider!=="ollama")throw new Error("请先填写平台API Key");
 return {provider:provider as MediaProvider,baseUrl,apiKey};
}
export class MediaProviderClient{
 constructor(readonly connection:Connection){}
 private headers(){return {...(this.connection.apiKey?{Authorization:(this.connection.provider==="fal-ai"?"Key ":"Bearer ")+this.connection.apiKey}:{}),"Content-Type":"application/json"};}
 async request(route:string,method="GET",body?:any,extra:Record<string,string>={},captureFile?:string){
  const url=new URL(/^https?:/.test(route)?route:this.connection.baseUrl+route);
  if(url.origin!==new URL(this.connection.baseUrl).origin)throw new Error("平台任务地址来源与提交平台不一致");
  let response:Response;
  try{response=await fetch(url,{method,headers:{...this.headers(),...extra},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(method==="GET"?30000:180000),redirect:"error"});}
  catch{throw new ProviderHttpError("平台连接中断，未自动重发。请保留任务记录并查询原任务。",504);}
  if(!response.ok)throw new ProviderHttpError("平台返回HTTP "+response.status+"；请求未自动重发",response.status,response.status>=400&&response.status<500&&![408,409,425,429].includes(response.status));
  const text=captureFile?await captureProviderResponse(response,captureFile,this.connection.apiKey):await response.text();
  if(!captureFile&&text.length>20*1024*1024)throw new ProviderHttpError("平台目录响应超过20MB",502);
  try{return JSON.parse(text);}catch{throw new ProviderHttpError("平台未返回有效JSON，任务可能已创建，请查询原任务",502);}
 }
 private falCatalog(query:URLSearchParams){const base=this.connection.baseUrl,url=new URL(base),catalogBase=url.hostname==="queue.fal.run"&&url.pathname==="/"?"https://api.fal.ai":base;return new MediaProviderClient({...this.connection,baseUrl:catalogBase}).request("/v1/models?"+query);}
 private async falEntry(model:string){const data=await this.falCatalog(new URLSearchParams({endpoint_id:model,expand:"openapi-3.0"})),entry=data.models?.find((row:any)=>row.endpoint_id===model);if(!entry||entry.metadata?.status==="deprecated"||entry.retires_at&&Date.parse(entry.retires_at)<=Date.now())throw new Error("fal模型不在可用实时目录中，请核对端点ID");return entry;}
 private async falModels(kind?:string){const models:any[]=[],seen=new Set<string>();let cursor:string|undefined;for(let page=0;page<50;page++){const query=new URLSearchParams({limit:"100",status:"active"});if(cursor)query.set("cursor",cursor);const data=await this.falCatalog(query);if(!Array.isArray(data.models))throw new Error("fal目录响应无效");for(const row of data.models){const category=row.metadata?.category??"unknown",mediaType=category.endsWith("-video")?"video":category.endsWith("-image")?"image":"unknown";if(!kind||mediaType===kind||mediaType==="unknown")models.push({id:row.endpoint_id,name:row.metadata?.display_name??row.endpoint_id,provider:"fal-ai",mediaType,description:row.metadata?.description,modes:[category]});}if(!data.has_more)return {models:[...new Map(models.map(model=>[model.id,model])).values()],manual:false};if(!data.next_cursor||seen.has(data.next_cursor))throw new Error("fal目录分页无效，请重新读取");cursor=data.next_cursor;seen.add(cursor!);}throw new Error("fal目录分页超过限制，请缩小查询范围");}
 async models(kind?:string){
  const provider=this.connection.provider;
  let route="/models";
  if(provider==="atlas-cloud")route="/api/v1/models";
  if(provider==="pollinations")route=new URL(this.connection.baseUrl).pathname.replace(/\/+$/,"").endsWith("/v1")?"/models":"/image/models";
  if(provider==="ollama")route="/api/tags";
  if(provider==="fal-ai")return this.falModels(kind);
  if(provider==="alibaba")return {models:[],manual:true,message:"填写所在地域已开通的模型ID，支持Qwen/Wan图片编辑及Wan首帧、首尾帧、续写和全能参考协议"};
  const data=await this.request(route);
  const rows=Array.isArray(data)?data:data.data??data.models??data.results??[];
  return {models:rows.map((r:any)=>{
   const id=provider==="ollama"?(r.name??r.model):r.id??r.model_id??r.model??r.name??(r.owner&&r.name?r.owner+"/"+r.name:undefined);
   const mediaType=r.mediaType??r.type??r.category??r.output?.[0]??"unknown";
   return {id:provider==="replicate"&&r.owner?r.owner+"/"+r.name:id,name:r.display_name??r.displayName??r.name??id,provider,mediaType,schema:r.schema,description:r.description,modes:r.modes??[],extra:{...((r.display_console!==undefined)?{display_console:r.display_console}:{}),supported_endpoints:r.supported_endpoints}};
  }).filter((m:any)=>m.id&&(!kind||m.mediaType==="unknown"||String(m.mediaType).toLowerCase().includes(kind))),manual:false};
 }
 async prepare(raw:any,kind:"image"|"video"):Promise<MediaPlan>{
  if(this.connection.provider==="pollinations"){
   if(!this.connection.apiKey)throw new Error("Pollinations图片生成需要API Key，请填写平台密钥");
   if(new URL(this.connection.baseUrl).hostname==="gen.pollinations.ai"&&this.connection.apiKey.startsWith("pk_"))throw new Error("Pollinations生成请使用sk_密钥，pk_仅用于应用授权");
  }
  let model=String(raw.model??raw.modelId??"").trim();const prompt=String(raw.prompt??"").trim(),o=raw.options??{};
  if(!model||model.length>300||!/^[\w./:@-]+$/.test(model)||model.split("/").some(s=>s==="."||s===".."))throw new Error("模型ID无效");
  if(!prompt||prompt.length>20000)throw new Error("请填写不超过20000字的提示词");
  if(!o||typeof o!=="object"||Array.isArray(o))throw new Error("options必须是对象");
  const first=raw.imageUrl??o.firstFrameUrl??o.referenceImageUrl,last=raw.lastImageUrl??o.lastFrameUrl;
  const images=raw.imageUrls??raw.referenceImageUrls??o.referenceImageUrls??[];
  const videos=raw.referenceVideoUrls??o.referenceVideoUrls??[],audios=raw.referenceAudioUrls??o.referenceAudioUrls??[];
  if(![images,videos,audios].every(Array.isArray)||images.length>30||videos.length>10||audios.length>10)throw new Error("参考素材列表无效或过多");
  const refs=await Promise.all([first,last,...images].map(value=>value?referenceImage(String(value)):undefined));
  const [firstImage,lastImage,...referenceImages]=refs;
  for(const url of [...videos,...audios])remoteMediaUrl(url);
  if(firstImage&&referenceImages.length)throw new Error("单参考/首帧与多参考图请分别指定，避免重复引用");
  const mode=raw.mode??(kind==="image"?(first||images.length?"image-to-image":"text-to-image"):(videos.length?"video-to-video":first||last||images.length?"image-to-video":audios.length?"audio-to-video":"text-to-video"));
  if(!(kind==="image"?["text-to-image","image-to-image"]:["text-to-video","image-to-video","video-to-video","audio-to-video"]).includes(mode))throw new Error("生成模式和媒体类型不匹配");
  if(mode.startsWith("text-")&&(first||last||images.length||videos.length||audios.length))throw new Error("已提供参考素材，请选择对应参考生成模式");
  if(mode==="image-to-video"&&!firstImage&&!lastImage&&!referenceImages.length&&!o.input)throw new Error("图生视频需要首帧或参考图片");
  if(mode==="image-to-image"&&!firstImage&&!referenceImages.length&&!o.input)throw new Error("图生图需要参考图片");
  if(mode==="video-to-video"&&!videos.length&&!o.input)throw new Error("视频参考模式需要参考视频");
  if(mode==="audio-to-video"&&!audios.length&&!o.input)throw new Error("音频参考模式需要参考音频");
  if(lastImage&&!firstImage&&!(this.connection.provider==="alibaba"&&videos.length)&&!(this.connection.provider==="siliconflow"&&model==="MiniMaxAI/MiniMax-H3"))throw new Error("尾帧需要同时提供首帧");
  const provider=this.connection.provider;
  const plan:MediaPlan={provider,model,kind,mode,prompt,input:{},endpoint:"",warnings:[]};
  const extra=o.input??o.extra??{};
  if(!extra||typeof extra!=="object"||Array.isArray(extra))throw new Error("平台Input参数必须是JSON对象");
  forbidSecrets(extra);
  if(provider==="replicate"||provider==="atlas-cloud"||provider==="fal-ai"){
   let doc:any,schema:any;
   if(provider==="replicate"){
    const [name,version]=model.split(":");if(!/^[\w-]+\/[\w.-]+$/.test(name))throw new Error("Replicate模型需为owner/name或owner/name:version");
    const data=await this.request("/models/"+name+(version?"/versions/"+encodeURIComponent(version):""));
    doc=version?data.openapi_schema:data.latest_version?.openapi_schema;
    schema=doc?.components?.schemas?.Input;
    plan.endpoint=version?"/predictions":"/models/"+name+"/predictions";
   }else if(provider==="fal-ai"){
    if(!/^[\w-]+\/[\w./-]+$/.test(model))throw new Error("fal模型需为完整端点ID");
    if(kind==="video"&&mode==="image-to-video"&&model.includes("/text-to-video")){const mapped=model.replace("/text-to-video","/image-to-video");await this.falEntry(mapped);model=mapped;plan.model=mapped;plan.warnings!.push("已根据实时目录将文生模型映射到图生模型："+mapped);}
    const entry=await this.falEntry(model),category=entry.metadata?.category;if(category&&/(?:image|video)$/.test(category)&&!category.endsWith("-"+kind))throw new Error("fal模型输出类型与当前生成类型不一致");doc=entry.openapi;if(!doc||doc.error)throw new Error("fal模型公开Input定义读取失败，未提交生成");
    const operation=doc.paths?.["/"+model]?.post??Object.entries(doc.paths??{}).find(([route,value]:[string,any])=>!!value.post&&!route.includes("/requests/"))?.[1] as any;schema=operation?.requestBody?.content?.["application/json"]?.schema??operation?.post?.requestBody?.content?.["application/json"]?.schema??doc.components?.schemas?.Input;
    plan.endpoint="/"+model;
   }else{
    const catalog=await this.models();
    if(kind==="video"&&mode==="image-to-video"&&model.includes("/text-to-video")){
      const mapped=model.replace("/text-to-video","/image-to-video");
      if(catalog.models.some((m:any)=>m.id===mapped&&m.extra?.display_console!==false)){
        plan.warnings!.push("已根据实时目录将文生模型映射到图生模型："+mapped);model=mapped;plan.model=mapped;
      }else throw new Error("实时目录中没有对应的图生视频模型，请选择可用i2v模型");
    }
    const entry=catalog.models.find((m:any)=>m.id===model);
    if(entry&&entry.mediaType!=="unknown"&&!String(entry.mediaType).toLowerCase().includes(kind))throw new Error("Atlas模型媒体类型与生成类型不一致");
    if(!entry||entry.extra?.display_console===false)throw new Error("Atlas实时目录中未找到可用模型ID，请重新读取目录");
    if(typeof entry.schema!=="string")throw new Error("Atlas模型没有公开Input定义，停止提交");
    const schemaUrl=new URL(entry.schema,this.connection.baseUrl);
    if(schemaUrl.protocol!=="https:"&&schemaUrl.origin!==new URL(this.connection.baseUrl).origin)throw new Error("模型定义地址无效");
    const response=await fetch(schemaUrl,{signal:AbortSignal.timeout(30000),redirect:"error"});
    if(!response.ok)throw new Error("无法读取模型Input定义");
    const rawSchema=await response.text();if(rawSchema.length>5*1024*1024)throw new Error("模型定义过大");
    doc=JSON.parse(rawSchema);schema=doc.components?.schemas?.Input;
    plan.endpoint="/api/v1/model/generate"+(kind==="image"?"Image":"Video");
   }
   if(!schema)throw new Error("模型没有公开Input定义");
   schema=resolveSchema(schema,doc);
   if(provider==="atlas-cloud"&&!schema.properties?.model){
    // Atlas' envelope always routes by model. Some public Input schemas require
    // it while omitting its property definition (including GPT Image 2).
    schema={...schema,properties:{...schema.properties,model:{type:"string"}}};
    plan.warnings!.push("已补齐Atlas生成接口的model路由字段");
   }
   const input:any={...extra},properties=schema.properties??{};
   if(provider==="atlas-cloud"&&properties.model)input.model=model;
   const assign=(names:string[],value:any,label:string)=>{
    if(value===undefined||Array.isArray(value)&&!value.length)return;
    const key=names.find(name=>properties[name]);
    if(!key)throw new Error("所选模型没有公开"+label+"参数，请选择对应模型，不会忽略素材");
    if(input[key]!==undefined&&JSON.stringify(input[key])!==JSON.stringify(value))throw new Error("通用参数与Input."+key+"内容冲突，请只保留一致的设置");
    input[key]=value;
   };
   assign(["prompt"],prompt,"提示词");
   assign(["first_frame_image","first_frame_url","start_image_url","start_image","first_frame","image_url","image","input_image"],firstImage,"首帧/参考图");
   assign(["last_frame_image","last_frame_url","end_image_url","end_image","last_frame","last_image_url","last_image"],lastImage,"尾帧");
   const assignReferences=(multiple:string[],single:string[],values:any[],label:string)=>{if(!values.length)return;if(multiple.some(key=>properties[key]))assign(multiple,values,label);else if(values.length===1)assign(single,values[0],label);else throw new Error("所选模型没有公开多"+label+"参数，请选择对应模型");};
   assignReferences(["reference_images","reference_image_urls","image_urls","images","input_images"],["image_url","image","input_image","first_frame_url"],referenceImages.filter(Boolean),"参考图");
   assignReferences(["reference_videos","reference_video_urls","video_urls"],["video_url","video"],videos,"参考视频");
   assignReferences(["reference_audios","reference_audio_urls","audio_urls"],["audio_url","audio"],audios,"参考音频");
   for(const [key,value] of Object.entries(o)){
    if(["input","extra","firstFrameUrl","lastFrameUrl","referenceImageUrl","referenceImageUrls","referenceVideoUrls","referenceAudioUrls"].includes(key)||value===undefined)continue;
    if(!properties[key])throw new Error("模型不支持options."+key+"，请按公开Input定义填写");
    if(input[key]===undefined)input[key]=value;
   }
   normalizeInputEnums(input,schema,doc,plan.warnings!);validateInput(input,schema,doc);plan.input=input;plan.schema=schema;plan.schemaDocument=doc;
   return plan;
  }
  if(provider==="ollama"){
   if(kind!=="image"||mode!=="text-to-image"||firstImage||lastImage||images.length||videos.length||audios.length)throw new Error("Ollama实验生图当前仅支持文生图，请选择支持的本机模型");
   const [version,detail]=await Promise.all([this.request("/api/version"),this.request("/api/show","POST",{model})]);
   if(!Array.isArray(detail.capabilities)||!detail.capabilities.some((capability:string)=>["image","image_generation","image-generation"].includes(capability)))throw new Error("当前Ollama运行端或模型未声明生图能力，请使用支持生图的实验版本和模型");
   const input:any={...extra};for(const [key,value] of Object.entries(o)){if(["input","extra"].includes(key)||value===undefined)continue;if(input[key]!==undefined&&input[key]!==value)throw new Error("Ollama参数重复且不一致："+key);input[key]=value;}
   for(const key of Object.keys(input))if(!["width","height","steps","seed","keep_alive"].includes(key))throw new Error("Ollama生图不支持参数："+key);
   for(const key of ["width","height"])if(input[key]!==undefined&&(!Number.isInteger(input[key])||input[key]<64||input[key]>4096))throw new Error("Ollama图片宽高需为64至4096整数");
   if(input.steps!==undefined&&(!Number.isInteger(input.steps)||input.steps<1||input.steps>200))throw new Error("Ollama步数需为1至200整数");if(input.seed!==undefined&&(!Number.isSafeInteger(input.seed)||input.seed<0))throw new Error("Ollama随机种子需为非负整数");if(input.keep_alive!==undefined&&typeof input.keep_alive!=="string"&&typeof input.keep_alive!=="number")throw new Error("Ollama keep_alive需为时间字符串或秒数");
   const seed=input.seed;delete input.seed;plan.endpoint="/api/generate";plan.input={...input,...(seed!==undefined?{options:{seed}}:{}),model,prompt,stream:false};plan.warnings!.push("Ollama实验生图接口："+String(version.version??"未知版本")+"；按当前运行端及模型能力核对，仅调用一次，不会把文本响应当作图片");return plan;
  }
  const supportedOptions:Record<string,string[]>={"fal-ai":[],"volcengine":kind==="image"?[]:["resolution","ratio","duration","seed","generate_audio"],"siliconflow":kind==="video"?["duration","resolution","ratio","seed"]:["size","image_size","negative_prompt","seed","num_inference_steps","guidance_scale","cfg","batch_size"],"alibaba":["duration","size","seed","prompt_extend","resolution","ratio","n","watermark","audio","shot_type","negative_prompt","enable_interleave"],openai:["size","quality","n","seed","response_format","background","output_format","output_compression","input_fidelity","mask","markup"],pollinations:["size","quality","n","seed","response_format"]};
  for(const key of Object.keys(o))if(!["input","extra","firstFrameUrl","lastFrameUrl","referenceImageUrl","referenceImageUrls","referenceVideoUrls","referenceAudioUrls",...(supportedOptions[provider]??[])].includes(key)&&o[key]!==undefined)throw new Error("当前平台不支持通用参数options."+key+"，请按模型文档填写Input");
  if(provider==="volcengine"){
   if(kind==="image"){
    if(lastImage||videos.length||audios.length)throw new Error("图片模型不接受视频、音频或尾帧");
    plan.endpoint="/images/generations";plan.input={...extra,model,prompt,...(firstImage||referenceImages.length?{image:referenceImages.length?[firstImage,...referenceImages].filter(Boolean):firstImage}:{})};
   }else{
    const content:any[]=[{type:"text",text:prompt}];
    if(firstImage)content.push({type:"image_url",image_url:{url:firstImage},role:"first_frame"});
    if(lastImage)content.push({type:"image_url",image_url:{url:lastImage},role:"last_frame"});
    for(const image of referenceImages.filter(Boolean))content.push({type:"image_url",image_url:{url:image},role:"reference_image"});
    for(const video of videos)content.push({type:"video_url",video_url:{url:video},role:"reference_video"});
    for(const audio of audios)content.push({type:"audio_url",audio_url:{url:audio},role:"reference_audio"});
    if(firstImage&&referenceImages.length)throw new Error("首尾帧模式与全模态参考模式请分别提交");
    plan.endpoint="/contents/generations/tasks";plan.input={...extra,model,content};
    for(const key of ["resolution","ratio","duration","seed","generate_audio"])if(o[key]!==undefined)plan.input[key]=o[key];
    validateArkVideoInput(plan.input,plan.warnings!);
   }
   return plan;
  }
  if(provider==="siliconflow"){
   if(kind==="image"){
    if(lastImage||videos.length||audios.length)throw new Error("硅基图片接口不支持尾帧、视频或音频参考");
    const references=[firstImage,...referenceImages].filter((value):value is string=>!!value),max=model==="Qwen/Qwen-Image-Edit-2509"?3:1;
    if(references.length>max)throw new Error("所选硅基图片模型最多接受"+max+"张参考图");
    if(references.length&&["image","image2","image3"].some(key=>extra[key]!==undefined))throw new Error("通用图片参考与Input.image不可重复指定");
    plan.endpoint="/images/generations";plan.input={...extra,model,prompt,...Object.fromEntries(references.map((image,index)=>[index?"image"+(index+1):"image",image]))};
    for(const key of ["size","image_size","negative_prompt","seed","num_inference_steps","guidance_scale","cfg","batch_size"]){
     if(o[key]===undefined)continue;const target=key==="size"?"image_size":key;
     if(plan.input[target]!==undefined&&JSON.stringify(plan.input[target])!==JSON.stringify(o[key]))throw new Error("通用参数与Input."+target+"内容冲突");
     plan.input[target]=o[key];if(key==="size")plan.warnings!.push("已将通用size适配为硅基image_size字段");
    }
    if(plan.input.image)plan.mode="image-to-image";
    validateSiliconFlowImageInput(plan.input,this.connection.baseUrl,plan.warnings!);
   }else{
    if(referenceImages.length||videos.length||audios.length)throw new Error("当前硅基视频协议只接受首尾帧");
    if(extra.images!==undefined&&(firstImage||lastImage))throw new Error("通用首尾帧与Input.images不可重复指定");
    plan.endpoint="/video/submit";plan.input={...extra,model,prompt,...(firstImage||lastImage?{images:[...(firstImage?[{url:firstImage,role:"first_frame"}]:[]),...(lastImage?[{url:lastImage,role:"last_frame"}]:[])]}:{})};
    for(const key of ["duration","resolution","ratio","seed"])if(o[key]!==undefined)plan.input[key]=o[key];
    validateSiliconFlowVideoInput(plan.input,this.connection.baseUrl,plan.warnings!);
   }return plan;
  }
  if(provider==="alibaba"){
   if(kind==='video'&&mode==='image-to-video'){
    const equivalents:Record<string,string>={'wan2.1-t2v-plus':'wan2.1-i2v-plus','wan2.1-t2v-turbo':'wan2.1-i2v-turbo','wan2.2-t2v-plus':'wan2.2-i2v-plus','wan2.5-t2v-preview':'wan2.5-i2v-preview','wan2.6-t2v':'wan2.6-i2v','wan2.7-t2v':'wan2.7-i2v','wan2.7-t2v-2026-04-25':'wan2.7-i2v-2026-04-25'};
    if(equivalents[model]){const original=model;model=equivalents[model];plan.model=model;plan.warnings!.push('已按官方同系列模型将文生视频适配为图生视频：'+original+' → '+model+'；请核对实际模型后确认');}
   }
   const adapted=alibabaMediaPlan(model,kind,prompt,firstImage,lastImage,referenceImages.filter((value):value is string=>!!value),videos,audios,o,extra);Object.assign(plan,adapted);return plan;
  }
  if(kind==="video")throw new Error("当前平台视频协议尚未接入，请使用已接入的视频平台");
  if(provider==="openai"){
   if(lastImage||videos.length||audios.length)throw new Error("OpenAI图片编辑不接受尾帧、视频和音频参考");const references=[firstImage,...referenceImages].filter((value):value is string=>!!value);let editImages:any[]=references.map(image_url=>({image_url}));if(extra.images!==undefined){if(references.length)throw new Error("通用图片参考与Input.images不可重复指定");if(!Array.isArray(extra.images)||!extra.images.length)throw new Error("Input.images需为非空参考图数组");editImages=await Promise.all(extra.images.map(async(item:any)=>{if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(key=>!["image_url","file_id"].includes(key))||Boolean(item.image_url)===Boolean(item.file_id))throw new Error("每张参考图需提供唯一image_url或file_id");if(item.file_id&&typeof item.file_id!=="string")throw new Error("file_id需为字符串");return item.image_url?{image_url:await referenceImage(item.image_url)}:item;}));}if(extra.image!==undefined)throw new Error("JSON图片编辑请使用通用参考图或Input.images");if(editImages.length>16)throw new Error("OpenAI图片编辑最多接受16张参考图");if(mode==="image-to-image"&&!editImages.length)throw new Error("图片编辑需要参考图");
   if(extra.stream)throw new Error("持久化图片任务不接受流式响应，请关闭stream");
   plan.endpoint=editImages.length?"/images/edits":"/images/generations";plan.input={...extra,model,prompt,...(editImages.length?{images:editImages}:{})};
   for(const key of ["size","quality","n","seed","response_format","background","output_format","output_compression","input_fidelity"])if(o[key]!==undefined)plan.input[key]=o[key];
   for(const key of ["mask","markup"]){const value=o[key]??extra[key];if(value!==undefined){if(!editImages.length)throw new Error("遮罩与标注需要参考图");const supplied=typeof value==="string"?{image_url:await referenceImage(value)}:value;if(!supplied||typeof supplied!=="object"||Array.isArray(supplied)||Object.keys(supplied).some(k=>!["image_url","file_id"].includes(k))||Boolean(supplied.image_url)===Boolean(supplied.file_id))throw new Error("遮罩或标注需提供唯一image_url或file_id");plan.input[key]=supplied.image_url?{image_url:await referenceImage(supplied.image_url)}:supplied;}}
   if(plan.input.mask&&plan.input.markup)throw new Error("遮罩和标注不能同时使用");if(editImages.length)plan.mode="image-to-image";validateOpenAiImageInput(plan.input,editImages.length>0,plan.warnings!);return plan;
  }
  if(firstImage||lastImage||images.length||videos.length||audios.length)throw new Error("该图片平台当前不接受参考编辑");
  plan.endpoint=(provider==="pollinations"&&!new URL(this.connection.baseUrl).pathname.replace(/\/+$/,"").endsWith("/v1")?"/v1":"")+"/images/generations";
  plan.input={...extra,model,prompt};
  for(const key of ["size","quality","n","seed","response_format"])if(o[key]!==undefined)plan.input[key]=o[key];
  return plan;
 }
 async submit(plan:MediaPlan,captureFile?:string){
  let body=plan.input;
  if(plan.provider==="replicate"){const version=plan.model.split(":")[1];body={input:plan.input,...(version?{version}:{})};}
  if(plan.provider==="atlas-cloud")body={...body,model:plan.model};
  const data=await this.request(plan.endpoint,"POST",body,plan.provider==="alibaba"&&plan.async!==false?{"X-DashScope-Async":"enable"}:{},captureFile);
  return this.parse(data,plan.kind);
 }
 parse(data:any,kind:"image"|"video"):RemoteTask{
  const p=this.connection.provider;
  if(p==="atlas-cloud"){
   if(data.code&&data.code!==200)throw new ProviderHttpError("Atlas未确认任务，保留操作记录以供查询",502);
   data=data.data??data;
  }
  if(p==="alibaba"){if(data.code&&!data.output?.task_id)throw new ProviderHttpError("阿里模型拒绝请求，请核对已开通模型和参数",400,true);const requestId=data.request_id;data={...(data.output??data),request_id:data.output?.task_id?undefined:requestId};}
  if(p==="ollama"){
   if(data.error)throw new ProviderHttpError("Ollama拒绝生图请求，请核对运行端版本及模型能力",400,true);
   const images=typeof data.image==="string"?[data.image]:Array.isArray(data.images)?data.images:[];if(!data.done||!images.length||images.some((item:any)=>typeof item!=="string"||!/^data:image\/(?:png|jpeg|webp);base64,|^[A-Za-z0-9+/=]+$/.test(item)))throw new ProviderHttpError("Ollama未返回已完成的图片，原响应已保留，未重新生成",502);
   return {status:"completed",resultUrls:images.map((item:string)=>item.startsWith("data:")?item:"data:image/png;base64,"+item)};
  }
  const id=data.request_id??data.requestId??data.task_id??data.id;
  const status=normalizeStatus(data.status??data.task_status??(p==="alibaba"&&data.choices?"completed":undefined)??(p==="openai"||p==="pollinations"||Array.isArray(data.data)||(p==="siliconflow"&&kind==="image"&&Array.isArray(data.images))?"completed":undefined));
  const outputs=p==="replicate"?data.output:p==="fal-ai"?(kind==="video"?data.video:data.images):data.outputs??data.results?.videos??data.data??data.content?.video_url??data.video_url??data.results??data.images??data.choices;
  const resultUrls=mediaUrls(outputs,kind);
  return {taskId:id?String(id):undefined,status,resultUrls,pollUrl:data.status_url??data.urls?.get,resultUrl:data.response_url,error:data.error?"平台任务失败":data.message&&status==="failed"?"平台任务失败":undefined,seed:typeof data.seed==="number"?data.seed:undefined};
 }
 async poll(task:{taskId:string;pollUrl?:string;resultUrl?:string;kind:"image"|"video"},captureBase?:string){
  const p=this.connection.provider,id=encodeURIComponent(task.taskId);
  let route=task.pollUrl??"",method="GET",body:any;
  if(!route){
   route=p==="atlas-cloud"?"/api/v1/model/prediction/"+id:p==="replicate"?"/predictions/"+id:p==="volcengine"?"/contents/generations/tasks/"+id:p==="alibaba"?"/tasks/"+id:p==="siliconflow"?"/video/status":"";
   if(p==="siliconflow"){method="POST";body={requestId:task.taskId};}
  }
  if(!route)throw new Error("该任务缺少查询地址，请恢复平台任务号和完整队列地址");
  const data=await this.request(route,method,body,{},captureBase?captureBase+".poll.json":undefined);
  let result=this.parse(data,task.kind);
  if(p==="fal-ai"&&result.status==="completed"&&!result.error){
   if(!task.resultUrl)throw new Error("fal任务缺少结果地址");
   result=this.parse(await this.request(task.resultUrl,"GET",undefined,{},captureBase?captureBase+".result.json":undefined),task.kind);
   if(result.status==="pending")result.status=result.error?"failed":"completed";
  }
  if(result.status==="completed"&&!result.resultUrls.length)throw new ProviderHttpError("平台显示完成但尚未返回可用素材，继续查询原任务",502);
  return {...result,taskId:task.taskId};
 }
}
export function normalizeStatus(value:any):RemoteTask["status"]{
 const status=String(value??"").toLowerCase();
 return ["completed","succeeded","succeed","success"].includes(status)?"completed":["failed","error","expired","aborted"].includes(status)?"failed":["cancelled","canceled"].includes(status)?"cancelled":["processing","running","in_progress"].includes(status)?"processing":"pending";
}
function mediaUrls(value:any,kind:string):string[]{
 if(!value)return [];
 if(typeof value==="string")return /^(https?:\/\/|data:image\/)/i.test(value)?[value]:[];
 if(Array.isArray(value))return value.flatMap(item=>mediaUrls(item,kind));
 if(typeof value==="object"){
  if(typeof value.b64_json==="string")return ["data:image/png;base64,"+value.b64_json];
  return mediaUrls(value.url??value.video_url??value.image_url??value.image??value.video??value.images??value.videos??value.output??value.message?.content??value.content,kind);
 }return [];
}
function remoteMediaUrl(value:unknown){
 if(typeof value!=="string")throw new Error("参考素材地址需为字符串");
 const url=new URL(value);
 if(url.protocol!=="https:"||url.username||url.password)throw new Error("参考视频和音频需先上传并提供HTTPS地址");
 return value;
}
async function referenceImage(value:string){
 if(value.startsWith("data:image/")){if(value.length>12*1024*1024||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))throw new Error("参考图片格式或大小无效");return value;}
 if(/^https:\/\//i.test(value))return remoteMediaUrl(value);
 if(value.startsWith("/api/files/"))value=decodeURIComponent(value.slice("/api/files/".length));
 if(!path.isAbsolute(value)||(!registeredStudioAsset(value)&&!registeredStudioOutput(value)))throw new Error("本机参考图必须先登记素材");
 if((await stat(value)).size>8*1024*1024)throw new Error("参考图不得超过8MB");
 const file=await readFile(value),mime=file[0]===137&&file[1]===80?"png":file[0]===255&&file[1]===216?"jpeg":file.toString("ascii",0,4)==="RIFF"&&file.toString("ascii",8,12)==="WEBP"?"webp":undefined;
 if(!mime)throw new Error("参考素材不是PNG、JPEG或WebP图片");
 return "data:image/"+mime+";base64,"+file.toString("base64");
}
function forbidSecrets(input:any){
 const text=JSON.stringify(input);if(text.length>20*1024*1024)throw new Error("平台Input过大");
 const visit=(v:any)=>{if(v&&typeof v==="object")for(const [k,item] of Object.entries(v)){if(/^(api[_-]?key|authorization|access[_-]?token|baseurl|webhook|webhook_events_filter)$/i.test(k))throw new Error("Input不得包含鉴权或回调配置");visit(item);}};visit(input);
}
export function resolveSchema(schema:any,doc:any):any{
 if(schema?.$ref){const target=schema.$ref;if(!target.startsWith("#/"))throw new Error("暂不支持外部参数定义引用");let value=doc;for(const key of target.slice(2).split("/"))value=value?.[key.replace(/~1/g,"/").replace(/~0/g,"~")];if(!value)throw new Error("参数定义引用不存在");return value;}
 return schema;
}
export function validateInput(value:any,raw:any,doc:any,label="Input",depth=0):void{
 if(depth>20)throw new Error("参数定义嵌套过深");
 const s=resolveSchema(raw,doc);if(!s)return;
 if(s.allOf)for(const item of s.allOf)validateInput(value,item,doc,label,depth+1);
 if(s.anyOf||s.oneOf){
  let matched=0;for(const item of s.anyOf??s.oneOf)try{validateInput(value,item,doc,label,depth+1);matched++;}catch{}
  if(!matched||s.oneOf&&matched!==1)throw new Error(label+"不符合可选参数类型");return;
 }
 if(s.enum&&!s.enum.includes(value))throw new Error(label+"不在平台允许的取值中："+s.enum.join(" / "));
 if(value===null){if(s.nullable||s.type==="null")return;throw new Error(label+"不允许为空");}
 if(s.type==="object"||s.properties){
  if(typeof value!=="object"||Array.isArray(value))throw new Error(label+"需为对象");
  for(const key of s.required??[])if(value[key]===undefined)throw new Error(label+"缺少必填项："+key);
  for(const [key,item] of Object.entries(value)){
   if(s.properties?.[key])validateInput(item,s.properties[key],doc,label+"."+key,depth+1);
   else if(s.additionalProperties!==true&&s.properties)throw new Error(label+"不支持参数："+key);
  }
 }
 if(s.type==="array"){
  if(!Array.isArray(value)||s.minItems!==undefined&&value.length<s.minItems||s.maxItems!==undefined&&value.length>s.maxItems)throw new Error(label+"数量不符合要求");
  for(const item of value)validateInput(item,s.items,doc,label+"[]",depth+1);
 }
 if(["number","integer"].includes(s.type)){
  if(typeof value!=="number"||!Number.isFinite(value)||s.type==="integer"&&!Number.isInteger(value)||s.minimum!==undefined&&value<s.minimum||s.maximum!==undefined&&value>s.maximum)throw new Error(label+"数值超出平台范围");
 }
 if(s.type==="boolean"&&typeof value!=="boolean")throw new Error(label+"需为布尔值");
 if(s.type==="string"&&(typeof value!=="string"||s.minLength!==undefined&&value.length<s.minLength||s.maxLength!==undefined&&value.length>s.maxLength))throw new Error(label+"字符串格式或长度不符合要求");
}


export function mediaPlanDigest(plan:MediaPlan){return createHash("sha256").update(JSON.stringify({provider:plan.provider,model:plan.model,kind:plan.kind,mode:plan.mode,prompt:plan.prompt,input:plan.input,endpoint:plan.endpoint,async:plan.async})).digest("hex");}
function normalizeInputEnums(input:any,raw:any,doc:any,warnings:string[]){
 const schema=resolveSchema(raw,doc);
 for(const [key,value] of Object.entries(input)){
  const property=resolveSchema(schema.properties?.[key],doc);
  if(!property?.enum||property.enum.includes(value))continue;
  const matches=property.enum.filter((allowed:any)=>String(allowed).toLowerCase()===String(value).toLowerCase());
  if(matches.length===1){input[key]=matches[0];warnings.push("已按模型定义规范"+key+"："+String(value)+" → "+String(matches[0]));}
 }
}
