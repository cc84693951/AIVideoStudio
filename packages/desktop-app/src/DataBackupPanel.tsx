import {useEffect,useState} from 'react';
import {SIDECAR_BASE,studioFetch} from './runtime-endpoints';
import {uiText} from './ui-text';
export function DataBackupPanel(){
 const [locations,setLocations]=useState<{state:string;outputs:string;gateway:string;command:string;shell?:string}>(),[directory,setDirectory]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{void studioFetch(SIDECAR_BASE+'/v1/data/locations').then(async response=>{const value=await response.json();if(!response.ok)throw new Error(value.error);setLocations(value);}).catch(error=>setNotice(error.message));},[]);
 const quote=(value:string)=>"'"+value.replaceAll("'",locations?.shell==='Terminal'?"'\\''":"''")+"'";
 async function copy(restore=false){
  if(!locations||!directory.trim())return;
  try{const command=locations.command+(restore?' restore':' backup')+' --state '+quote(locations.state)+' --outputs '+quote(locations.outputs)+' --gateway '+quote(locations.gateway)+(restore?' --bundle ':' --destination ')+quote(directory.trim());await navigator.clipboard.writeText(command);setNotice('命令已复制；退出软件后在 '+(locations.shell??'PowerShell')+' 运行。');}catch(error){setNotice((error as Error).message);}
 }
 return <section className="fields"><h2>{uiText('全部数据备份与恢复')}</h2><p className="hint">{uiText('包含项目、脚本历史、人物、候选、任务记录、配置和交付素材。先退出软件，再运行备份命令。')}</p>
  {locations&&[['项目数据',locations.state],['交付文件',locations.outputs],['模型与账户配置',locations.gateway]].map(([label,value])=><label key={label}>{uiText(label)}<input readOnly value={value}/></label>)}
  <label>{uiText('完整备份目录')}<input value={directory} onChange={event=>setDirectory(event.target.value)} placeholder={uiText('输入一个新的本机备份目录')}/></label>
  <div className="actions"><button disabled={!locations||!directory.trim()} onClick={()=>void copy()}>{uiText('复制全量备份命令')}</button><button disabled={!locations||!directory.trim()} onClick={()=>void copy(true)}>{uiText('复制恢复命令')}</button></div>
  <small>{uiText('恢复时先将当前数据目录改名保留。迁移工具校验每个文件，并更新素材与剪映草稿路径。Windows加密密钥在原账户可恢复，换Windows账户需重新填写。')}</small><output role="status">{uiText(notice)}</output>
 </section>;
}
