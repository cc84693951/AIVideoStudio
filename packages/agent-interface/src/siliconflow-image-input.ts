// https://docs.siliconflow.cn/docs/api/images-generations-post
export function validateSiliconFlowImageInput(input:Record<string,any>,baseUrl:string,warnings:string[]){
 const official=['api.siliconflow.cn','api.siliconflow.com'].includes(new URL(baseUrl).hostname),model=String(input.model);
 const qwen=/^Qwen\/Qwen-Image(?:-Edit(?:-2509)?)?$/.test(model),edit=/^Qwen\/Qwen-Image-Edit(?:-2509)?$/.test(model),kolors=model==='Kwai-Kolors/Kolors',moss=model==='OpenMOSS-Team/MOSS-Image';
 if(input.batch_size!==undefined&&(official||qwen||kolors||moss))throw new Error('硅基当前图片接口已移除batch_size，请移除此参数');
 if(!qwen&&!kolors&&!moss)return;
 const allowed=['model','prompt','negative_prompt','image_size','seed','num_inference_steps','guidance_scale','cfg','image','image2','image3'];
 for(const key of Object.keys(input))if(!allowed.includes(key))throw new Error('当前硅基图片接口不支持参数：'+key);
 if(input.negative_prompt!==undefined&&typeof input.negative_prompt!=='string')throw new Error('negative_prompt需为字符串');
 if(input.num_inference_steps!==undefined&&(!Number.isSafeInteger(input.num_inference_steps)||input.num_inference_steps<1||input.num_inference_steps>100))throw new Error('num_inference_steps需为1至100整数');
 if(input.seed!==undefined&&(!Number.isSafeInteger(input.seed)||input.seed>9999999999))throw new Error('seed需为不超过9999999999的整数');
 if(input.guidance_scale!==undefined&&(!kolors||typeof input.guidance_scale!=='number'||!Number.isFinite(input.guidance_scale)||input.guidance_scale>20))throw new Error('guidance_scale仅用于Kolors且需为不超过20的数值');
 if(input.cfg!==undefined&&(!qwen||typeof input.cfg!=='number'||!Number.isFinite(input.cfg)||input.cfg<.1||input.cfg>20))throw new Error('cfg仅用于Qwen-Image且需为0.1至20的数值');
 if(edit&&input.image_size!==undefined)throw new Error('Qwen-Image编辑模型不支持image_size，输出保持参考图的画幅');
 if(input.image_size!==undefined){
  if(typeof input.image_size!=='string')throw new Error('image_size需为宽x高字符串');
  const size=input.image_size.toLowerCase().replace('*','x');if(!/^[1-9]\d{1,4}x[1-9]\d{1,4}$/.test(size))throw new Error('image_size需为正整数宽x高字符串');
  if(moss&&!['1024x1024','832x1216','1216x832','896x1152','1152x896','768x1344','1344x768','1568x672'].includes(size))throw new Error('MOSS-Image需使用当前文档支持的8种尺寸之一');
  if(size!==input.image_size){warnings.push('已规范硅基图片尺寸：'+input.image_size+' → '+size);input.image_size=size;}
 }else if(!edit){input.image_size=moss||kolors?'1024x1024':'1328x1328';}
 const max=model==='Qwen/Qwen-Image-Edit-2509'?3:1;
 for(const [index,key] of ['image','image2','image3'].entries()){
  if(input[key]===undefined)continue;if(index>=max)throw new Error('当前模型不支持'+key+'，多图编辑需选择Qwen-Image-Edit-2509');
  const value=input[key];if(typeof value!=='string'||!/^https:\/\//i.test(value)&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value))throw new Error(key+'需为HTTPS或受支持的图片Base64');
  if(/^https:/i.test(value)){const url=new URL(value);if(url.username||url.password)throw new Error('参考图地址不能包含认证信息');}
 }
 if((edit||input.image2||input.image3)&&!input.image)throw new Error('图片编辑需要第一张参考图image');
}
