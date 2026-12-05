// https://docs.siliconflow.cn/docs/api/video-submit-post
// https://docs.siliconflow.cn/docs/release-notes/overview (2026-11-03)
export function validateSiliconFlowVideoInput(input:Record<string,any>,baseUrl:string,warnings:string[]){
 const official=['api.siliconflow.cn','api.siliconflow.com'].includes(new URL(baseUrl).hostname);
 if(official&&/^Wan-AI\/Wan2[.]2-(?:T2V|I2V)-A14B$/.test(input.model))throw new Error('该Wan2.2模型已于2026-11-10下线，请从实时目录重新选择有效模型');
 if(input.model!=='MiniMaxAI/MiniMax-H3')return;
 const allowed=['model','prompt','duration','resolution','ratio','images','seed'];
 for(const key of Object.keys(input))if(!allowed.includes(key))throw new Error('当前硅基MiniMax-H3不支持参数：'+key+'，请按当前接口定义填写');
 if(input.duration!==undefined&&(!Number.isSafeInteger(input.duration)||input.duration<5||input.duration>15))throw new Error('MiniMax-H3 duration需为5至15整数秒');
 for(const [key,values] of [['resolution',['480p','768p']],['ratio',['1:1','3:4','4:3','9:16','16:9','21:9']]] as [string,string[]][]){
  if(input[key]===undefined)continue;
  const value=input[key];if(typeof value!=='string'||!values.includes(value.toLowerCase()))throw new Error(key+'需为：'+values.join(' / '));
  if(value!==value.toLowerCase()){input[key]=value.toLowerCase();warnings.push('已按硅基模型定义规范'+key+'：'+value+' → '+input[key]);}
 }
 if(input.seed!==undefined&&!Number.isSafeInteger(input.seed))throw new Error('seed需为整数');
 if(input.images!==undefined){
  if(!Array.isArray(input.images)||input.images.length>2)throw new Error('当前模型最多接受一张首帧和一张尾帧');
  const roles=new Set<string>();
  for(const image of input.images){
   if(!image||typeof image!=='object'||!['first_frame','last_frame'].includes(image.role)||roles.has(image.role)||typeof image.url!=='string'||Object.keys(image).some(key=>!['url','role'].includes(key)))throw new Error('每张参考图需要唯一first_frame或last_frame角色和url');
   roles.add(image.role);
   if(!/^https:\/\//i.test(image.url)&&!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image.url))throw new Error('参考图url需为HTTPS地址或受支持的图片Base64');
   if(/^https:/i.test(image.url)){const url=new URL(image.url);if(url.username||url.password)throw new Error('参考图地址不能包含认证信息');}
  }
 }
 input.duration??=5;
 input.resolution??='768p';
 if(!input.images?.length)input.ratio??='16:9';
}
