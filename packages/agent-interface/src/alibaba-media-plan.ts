// Independently implemented from the public Alibaba Cloud request contracts.
// Region/workspace endpoints come from the saved connection, never from model output.
export function alibabaMediaPlan(model:string,kind:"image"|"video",prompt:string,first:string|undefined,last:string|undefined,images:string[],videos:string[],audios:string[],options:any,extra:any){
 const parameters:any={...extra};for(const key of ["duration","size","seed","prompt_extend","resolution","ratio","n","watermark","audio","shot_type","negative_prompt","enable_interleave"])if(options[key]!==undefined){if(parameters[key]!==undefined&&parameters[key]!==options[key])throw new Error("通用参数与Input."+key+"冲突");parameters[key]=options[key];}
 const allow=(keys:string[])=>{for(const key of Object.keys(parameters))if(!keys.includes(key))throw new Error("所选阿里模型不支持参数："+key);};
 const integer=(key:string,min:number,max:number)=>{if(parameters[key]!==undefined&&(!Number.isInteger(parameters[key])||parameters[key]<min||parameters[key]>max))throw new Error("阿里参数"+key+"需为"+min+"至"+max+"的整数");};
 const enumeration=(key:string,values:unknown[])=>{if(parameters[key]!==undefined&&!values.includes(parameters[key]))throw new Error("阿里参数"+key+"不在允许值中："+values.join(" / "));};
 for(const key of ["prompt_extend","watermark","audio","enable_interleave"])if(parameters[key]!==undefined&&typeof parameters[key]!=="boolean")throw new Error("阿里参数"+key+"需为布尔值");
 integer("seed",0,2147483647);if(parameters.resolution!==undefined){const source=parameters.resolution;parameters.resolution=String(source).toUpperCase();}
 const input:any={prompt};if(parameters.negative_prompt!==undefined){if(typeof parameters.negative_prompt!=="string"||parameters.negative_prompt.length>500)throw new Error("负面提示词应不超过500字");input.negative_prompt=parameters.negative_prompt;delete parameters.negative_prompt;}
 if(kind==="image"){
  if(last||videos.length||audios.length)throw new Error("图片模型不接受尾帧、视频或音频参考");const refs=[first,...images].filter((item):item is string=>!!item),qwen=model.startsWith("qwen-image"),wan=/^wan2[.][567]-(?:image|t2i|i2i)/.test(model);
  if(!qwen&&!wan)throw new Error("请选择已支持的Qwen Image或Wan2.5至2.7图片模型");
  const max=qwen?(model.startsWith("qwen-image-3")?3:model.startsWith("qwen-image-2.1")?10:3):model.startsWith("wan2.7")?9:4;if(refs.length>max)throw new Error("该图片模型最多接受"+max+"张参考图");
  if(/-t2i/.test(model)&&refs.length)throw new Error("文生图模型不能接收参考图，请选择对应图片编辑模型");if(/-i2i|qwen-image-edit/.test(model)&&!refs.length)throw new Error("图片编辑模型需要参考图");
  if(prompt.length>(model.startsWith("wan2.5")||model.startsWith("wan2.6")?2000:5000)&&!qwen)throw new Error("提示词超出所选图片模型限制，未截断内容");
  if(input.negative_prompt!==undefined){if(model.startsWith("wan2.7")||qwen&&!model.startsWith("qwen-image-3"))throw new Error("所选图片模型不支持负面提示词");if(model!=="wan2.5-i2i-preview"){parameters.negative_prompt=input.negative_prompt;delete input.negative_prompt;}}
  allow(qwen?["size","seed","n","prompt_extend","watermark","negative_prompt","response_format","prompt_extend_mode","enable_thinking"]:["size","seed","n","prompt_extend","watermark","negative_prompt","enable_interleave","max_images","color_palette"]);integer("n",1,model.startsWith("wan2.7")?12:6);if(qwen){enumeration("response_format",["url","b64_json"]);enumeration("prompt_extend_mode",["direct","agent"]);if(refs.length&&parameters.prompt_extend_mode==="agent")throw new Error("Qwen参考编辑不能使用agent提示词扩写");if(parameters.enable_thinking!==undefined&&typeof parameters.enable_thinking!=="boolean")throw new Error("enable_thinking需为布尔值");if(parameters.enable_thinking&&parameters.prompt_extend===false)throw new Error("思考模式需要开启提示词扩写");}
  if(parameters.size!==undefined){if(typeof parameters.size!=="string")throw new Error("图片size需为分辨率字符串");if(/^[124]k$/i.test(parameters.size))parameters.size=parameters.size.toUpperCase();const dimensions=/^(\d{2,5})[x*](\d{2,5})$/.exec(parameters.size);if(dimensions){const width=Number(dimensions[1]),height=Number(dimensions[2]),maximum=model.startsWith("wan2.7-image-pro")&&!refs.length?4096:2048,minimum=qwen?512:768;if(width*height<minimum**2||width*height>maximum**2||width/height<(qwen?1/8:1/4)||width/height>(qwen?8:4))throw new Error("图片尺寸超出所选模型范围");parameters.size=width+"*"+height;}else if(qwen||!["1K","2K","4K"].includes(parameters.size))throw new Error("该模型size需为合法宽*高或支持的分辨率档");if(parameters.size==="4K"&&(!model.startsWith("wan2.7-image-pro")||refs.length||parameters.enable_interleave))throw new Error("4K仅用于Wan2.7 Image Pro单图文生图");}
  if(model==="wan2.5-i2i-preview")return {endpoint:"/services/aigc/image2image/image-synthesis",input:{model,input:{...input,images:refs},parameters},async:true};
  if(refs.length&&parameters.enable_interleave===undefined&&!qwen)parameters.enable_interleave=false;
  const message={role:"user",content:[...refs.map(image=>({image})),{text:prompt}]};
  return {endpoint:qwen?"/services/aigc/multimodal-generation/generation":"/services/aigc/image-generation/generation",input:{model,input:{messages:[message],...(input.negative_prompt?{negative_prompt:input.negative_prompt}:{})},parameters},async:!qwen};
 }
 const modern=model.startsWith("wan3.0-"),newI2v=model.startsWith("wan2.7-i2v"),legacyI2v=/^wan2[.][1256]-i2v/.test(model),keyframes=/^wan2[.]2-kf2v/.test(model),text=/^wan2[.][12567]-t2v/.test(model);
 if(!modern&&!newI2v&&!legacyI2v&&!keyframes&&!text)throw new Error("请选择Wan文生、图生、首尾帧或Wan3.0视频模型");
 if(prompt.length>(modern?20000:5000))throw new Error("视频提示词超出所选模型限制，未截断内容");
 allow(["duration","size","seed","prompt_extend","resolution","ratio","watermark","audio","shot_type","multi_shots"]);
 let endpoint="/services/aigc/video-generation/video-synthesis";
 if(modern){
  allow(["duration","resolution","ratio","seed","watermark","audio"]);
  if((first||last)&&(images.length||videos.length||audios.length))throw new Error("Wan3.0首尾帧与全能参考不可混用");if(images.length>10||videos.length>5||audios.length>5)throw new Error("Wan3.0最多接受10图、5视频和5音频参考");
  input.media=[...(first?[{type:"first_frame",url:first}]:[]),...(last?[{type:"last_frame",url:last}]:[]),...images.map(url=>({type:"reference_image",url})),...videos.map(url=>({type:"reference_video",url})),...audios.map(url=>({type:"reference_audio",url}))];
  if(parameters.duration!==-1)integer("duration",2,30);enumeration("resolution",["480P","720P","1080P"]);enumeration("ratio",["adaptive","21:9","16:9","4:3","1:1","3:4","9:16"]);
 }else if(newI2v){
  allow(["duration","resolution","seed","prompt_extend","watermark"]);
  const start=first??(images.length===1?images[0]:undefined);if(images.length>1||videos.length>1||audios.length>1||start&&videos.length||videos.length&&audios.length)throw new Error("Wan2.7图生仅支持单首帧、首尾帧或单视频续写；音频仅可与图片组合");if(!start&&!videos.length)throw new Error("Wan2.7图生视频需要首帧或用于续写的视频");
  input.media=[...(start?[{type:"first_frame",url:start}]:[]),...videos.map(url=>({type:"first_clip",url})),...(last?[{type:"last_frame",url:last}]:[]),...audios.map(url=>({type:"driving_audio",url}))];integer("duration",2,15);enumeration("resolution",["720P","1080P"]);
 }else if(legacyI2v){
  if(prompt.length>(/^wan2[.][56]/.test(model)?1500:800))throw new Error("提示词超过所选图生模型限制，未截断内容");
  allow(["duration","resolution","seed","prompt_extend","watermark",...(model.startsWith("wan2.6")?["audio","shot_type","multi_shots"]:[])]);
  const start=first??(images.length===1?images[0]:undefined);if(!start||images.length>1||last||videos.length||audios.length>1)throw new Error("该图生模型只支持单首帧，尾帧请使用kf2v或Wan2.7图生模型");if(audios.length&&!/^wan2[.][56]/.test(model))throw new Error("该图生模型不支持音频参考");input.img_url=start;if(audios[0])input.audio_url=audios[0];integer("duration",model.startsWith("wan2.6")?2:model==='wan2.1-i2v-turbo'?3:5,model.startsWith("wan2.6")?15:model.startsWith("wan2.5")?10:5);if(model.startsWith("wan2.5"))enumeration("duration",[5,10]);
  const resolutions=model.startsWith('wan2.6')?['720P','1080P']:model==='wan2.2-i2v-flash'||model==='wan2.1-i2v-turbo'?['480P','720P']:model==='wan2.2-i2v-plus'?['480P','1080P']:model==='wan2.1-i2v-plus'?['720P']:['480P','720P','1080P'];
  enumeration('resolution',resolutions);parameters.resolution??=model.startsWith('wan2.1')||model==='wan2.2-i2v-flash'?'720P':'1080P';parameters.duration??=5;
  if(parameters.audio!==undefined&&model!=='wan2.6-i2v-flash')throw new Error('audio开关仅用于wan2.6-i2v-flash；其他旧版有声模型不能以此关闭原生音频');
  if(parameters.multi_shots!==undefined&&typeof parameters.multi_shots!=='boolean')throw new Error('multi_shots需为布尔值');enumeration('shot_type',['single','multi']);
 }else if(keyframes){
  allow(["duration","resolution","seed","prompt_extend","watermark"]);
  if(!first||!last||images.length||videos.length||audios.length)throw new Error("Wan2.2首尾帧模型需要一张首帧和一张尾帧");input.first_frame_url=first;input.last_frame_url=last;endpoint="/services/aigc/image2video/video-synthesis";integer("duration",5,5);enumeration("resolution",["480P","720P","1080P"]);
 }else{
  allow(["duration","size","seed","prompt_extend","watermark","audio","shot_type","multi_shots"]);
  if(first||last||images.length||videos.length||audios.length)throw new Error("文生视频模型不能接收图片或视频参考，请改选图生模型");integer("duration",1,15);
 }
 return {endpoint,input:{model,input,parameters},async:true};
}
