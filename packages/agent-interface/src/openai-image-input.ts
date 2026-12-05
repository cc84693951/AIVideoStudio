// Official Images generation/edit references, checked 2026-12-04:
// https://developers.openai.com/api/reference/resources/images/methods/generate
// https://developers.openai.com/api/reference/resources/images/methods/edit/
// https://developers.openai.com/api/docs/guides/image-generation
export function validateOpenAiImageInput(input:Record<string,any>,editing:boolean,warnings:string[]){
  const model=String(input.model),modern=/^gpt-image-2(?:[.-]|$)/.test(model)||model==="chatgpt-image-latest";
  const legacy=/^gpt-image-1(?:[.-]|$)/.test(model);
  if(!modern&&!legacy)return; // Custom compatible models retain their own protocol.
  const present=(key:string)=>input[key]!==undefined&&input[key]!==null;
  for(const key of ['seed','response_format'])if(present(key))throw new Error(model+"不支持"+key+"，请移除此参数");
  if(present('input_fidelity')&&(modern||!editing))throw new Error("该模型无需input_fidelity，请移除此参数");
  const enumeration=(key:string,allowed:string[])=>{
    if(!present(key))return;
    const value=input[key];if(typeof value!=="string"||!allowed.includes(value.toLowerCase()))throw new Error(key+"需为："+allowed.join(" / "));
    if(value!==value.toLowerCase()){input[key]=value.toLowerCase();warnings.push("已按官方定义规范"+key+"："+value+" → "+input[key]);}
  };
  const integer=(key:string,min:number,max:number)=>{if(present(key)&&(!Number.isSafeInteger(input[key])||input[key]<min||input[key]>max))throw new Error(key+"需为"+min+"至"+max+"整数");};
  const extended=/^gpt-image-2[.][56]-(?:flare|sunburst)(?:-|$)/.test(model)||model==="chatgpt-image-latest";
  enumeration('quality',extended?['auto','low','medium','high','xhigh','max']:['auto','low','medium','high']);
  enumeration('background',['auto','opaque','transparent']);
  enumeration('output_format',extended?['png','jpeg','webp','gif','svg']:['png','jpeg','webp']);
  enumeration('moderation',['auto','low']);enumeration('complexity',['low','medium','high']);
  enumeration('input_fidelity',model.startsWith('gpt-image-1-mini')?['low']:['low','high']);
  integer('n',1,10);integer('output_compression',0,100);integer('partial_images',0,3);
  if(present('stream')&&typeof input.stream!=="boolean")throw new Error("stream需为布尔值");
  if(input.stream===true||input.partial_images>0)throw new Error("持久化图片任务不接受流式响应或中间图，请关闭stream和partial_images");
  const format=input.output_format??'png';
  if(input.background==='transparent'&&!['png','webp'].includes(format))throw new Error("透明背景输出需为PNG或WebP");
  if(present('output_compression')&&!['jpeg','webp'].includes(format))throw new Error("output_compression仅用于JPEG或WebP输出");
  if(present('size')){
    if(typeof input.size!=="string")throw new Error("size需为auto或宽x高字符串");
    const size=input.size.toLowerCase().replace('*','x');
    if(size!=='auto'){
      const match=/^(\d{2,5})x(\d{2,5})$/.exec(size);if(!match)throw new Error("size需为auto或宽x高字符串");
      const width=Number(match[1]),height=Number(match[2]);
      if(modern&&(width%16||height%16))throw new Error("图片宽高需为16的倍数");
      if(!modern&&!['1024x1024','1536x1024','1024x1536'].includes(size))throw new Error("所选模型仅支持1024x1024、1536x1024、1024x1536或auto");
      if(modern&&format!=='gif'&&(width%16||height%16||Math.max(width,height)>3840||Math.max(width,height)/Math.min(width,height)>3||width*height<655360||width*height>8294400))throw new Error("图片宽高需为16的倍数、最大边3840、比例不超过3:1、总像素655360至8294400");
    }
    if(size!==input.size){warnings.push("已规范图片size："+input.size+" → "+size);input.size=size;}
  }
  if(present('safety_identifier')&&(typeof input.safety_identifier!=="string"||input.safety_identifier.length>128))throw new Error("safety_identifier需为不超过128字的字符串");
  if(input.prompt.length>32000)throw new Error("图片提示词超过32000字，未截断内容");
  if(format==='svg'){
    if((input.n??1)!==1||present('output_compression'))throw new Error("SVG输出需n=1且不能设置output_compression");
    if(present('svg')&&(!input.svg||typeof input.svg!=="object"||Array.isArray(input.svg)))throw new Error("svg需为JSON对象");
  }else if(present('svg'))throw new Error("svg参数仅用于SVG输出");
  if(format==='gif'){
    integer('frame_count',2,16);integer('frame_duration_ms',20,655350);
    if(present('mask')||present('output_compression'))throw new Error("GIF输出不支持mask或output_compression");
  }else if(present('frame_count')||present('frame_duration_ms'))throw new Error("帧数和帧间隔参数仅用于GIF输出");
}
