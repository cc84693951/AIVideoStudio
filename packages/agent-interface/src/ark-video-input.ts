// https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh
// Native model IDs only: custom Endpoint IDs retain their configured protocol.
export function validateArkVideoInput(input:Record<string,any>,warnings:string[]){
 const model=String(input.model),v25=/seedance[-.]2[-.]5(?:-|$)/i.test(model),v20=/seedance[-.]2[-.]0(?:-|$)/i.test(model);
 if(!v25&&!v20)return;
 const compact=/flash|fast|mini/i.test(model),content=input.content as any[];
 const count=(role:string)=>content.filter(item=>item.role===role).length;
 const first=count('first_frame'),last=count('last_frame'),images=count('reference_image'),videos=count('reference_video'),audios=count('reference_audio');
 if((first||last)&&(images||videos||audios))throw new Error('方舟首尾帧模式与全模态参考需分开使用');
 if(first>1||last>1||last&&!first)throw new Error('首尾帧模式需要唯一首帧，尾帧最多一张');
 const imageMax=v25?(compact?10:30):9,mediaMax=v25?(compact?5:10):3;
 if(images>imageMax||videos>mediaMax||audios>mediaMax)throw new Error(`所选模型最多接受${imageMax}张参考图、${mediaMax}个参考视频和${mediaMax}段参考音频`);
 if(v20&&audios&&!images&&!videos)throw new Error('Seedance 2.0音频参考还需至少一张参考图或一个参考视频');
 const present=(key:string)=>input[key]!==undefined&&input[key]!==null;
 const enumeration=(key:string,allowed:string[])=>{
  if(!present(key))return;const value=input[key];
  if(typeof value!=='string'||!allowed.includes(value.toLowerCase()))throw new Error(key+'需为：'+allowed.join(' / '));
  if(value!==value.toLowerCase()){input[key]=value.toLowerCase();warnings.push('已按方舟模型定义规范'+key+'：'+value+' → '+input[key]);}
 };
 enumeration('resolution',compact?['480p','720p']:['480p','720p','1080p','4k']);
 enumeration('ratio',['16:9','4:3','1:1','3:4','9:16','21:9','adaptive']);
 enumeration('omni_reference_task_type',['auto','reference','edit','extend']);
 if(present('omni_reference_task_type')&&!v25)throw new Error('omni_reference_task_type仅用于Seedance 2.5系列');
 const task=input.omni_reference_task_type??'auto';
 if(['edit','extend'].includes(task)&&!videos)throw new Error('视频编辑和延长需要至少一个参考视频');
 if(v25&&(first||last||['edit','extend'].includes(task))){
  if(present('ratio')&&input.ratio!=='adaptive')throw new Error('Seedance 2.5首尾帧、视频编辑和延长仅支持ratio=adaptive');
  if(!present('ratio')){input.ratio='adaptive';warnings.push('按当前任务类型保持输入画幅：ratio=adaptive');}
 }
 if(present('duration')&&(!Number.isSafeInteger(input.duration)||input.duration!==-1&&(input.duration<4||input.duration>(v25?30:15))))throw new Error('duration需为4至'+(v25?30:15)+'整数秒或-1');
 if(v25&&task==='edit'){
  if(present('duration')&&input.duration!==-1)throw new Error('Seedance 2.5视频编辑需duration=-1以保持源时长');
  if(!present('duration')){input.duration=-1;warnings.push('视频编辑保持源时长：duration=-1');}
 }
 for(const key of ['generate_audio','watermark','return_last_frame','camera_fixed'])if(present(key)&&typeof input[key]!=='boolean')throw new Error(key+'需为布尔值');
 enumeration('output_format',v25?['mp4','mov']:['mp4']);
}
