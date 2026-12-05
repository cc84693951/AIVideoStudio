import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import {useEffect,useState} from "react";import {uiText} from "./ui-text";
const fields=[["ffmpeg","FFmpeg 程序"],["ffprobe","FFprobe 程序"],["ttsPython","Edge-TTS Python 环境"],["asrPython","语音识别 Python 环境"],["asrModel","ONNX 识别模型"],["asrTokens","识别词表 tokens.txt"]] as const;
export function RuntimeSettingsEditor({changed}:{changed?:()=>void}){
 const [settings,setSettings]=useState<any>(),[paths,setPaths]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 async function load(){const response=await fetch(SIDECAR_BASE + "/v1/settings/runtime");const data=await response.json();if(!response.ok)throw new Error(data.error);setSettings(data);setPaths(data.paths??{});setNotice(data.error??"");}
 useEffect(()=>{void load().catch(error=>setNotice(error.message));},[]);
 async function save(){if(!settings)return;setBusy(true);try{const response=await fetch(SIDECAR_BASE + "/v1/settings/runtime",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({paths,expectedRevision:settings.revision})});const data=await response.json();if(!response.ok)throw new Error(data.error);setSettings(data);setNotice("运行组件路径已保存，下次启动自动恢复");changed?.();}catch(error){setNotice((error as Error).message);}finally{setBusy(false);}}
 return <section className="fields runtime-settings"><h2>{uiText("运行组件路径")}</h2><p>{uiText("留空使用本机默认环境；填写完整文件路径后，会先核对程序类型再保存。")}</p><fieldset disabled={busy||!settings}>{fields.map(([key,label])=><label key={key}>{uiText(label)}<input aria-label={uiText(label)} value={paths[key]??""} placeholder={uiText("使用本机默认环境")} onChange={event=>setPaths(previous=>({...previous,[key]:event.target.value}))}/></label>)}</fieldset><div className="pair"><button disabled={busy||!settings||!!settings.error} onClick={()=>void save()}>{uiText(busy?"正在核对组件…":"核对并保存组件路径")}</button><button disabled={busy} onClick={()=>void load().catch(error=>setNotice(error.message))}>{uiText("重新读取组件设置")}</button></div><output role="status">{uiText(notice)}</output></section>;
}
