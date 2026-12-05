import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import {uiText} from "./ui-text";
import {useEffect,useRef,useState} from "react";
import {projectStorage,type Lane,type SavedProject} from "./workspace";
export function QuickProduce({lane,autoStart,snapshot,queued,onBusy,token}:{lane:Lane;autoStart?:boolean;snapshot:()=>SavedProject;apply:(project:SavedProject)=>void;request:(route:string,options:RequestInit)=>Promise<Response>;queued:()=>void;onBusy:(busy:boolean)=>void;token?:string}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[stock,setStock]=useState("openverse"),[useStock,setUseStock]=useState(true),[run,setRun]=useState<any>(),[loaded,setLoaded]=useState(false);
 const autoStarted=useRef(false),operation=useRef<string|undefined>(undefined),project=snapshot(),identity=project.sku?.skuId??project.topic?.projectId,route=SIDECAR_BASE + "/api/project/"+encodeURIComponent(identity??"")+"/pipeline?lane="+lane;
 async function api(body?:any){const response=await fetch(route,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})}:undefined,body:body?JSON.stringify(body):undefined});const value=await response.json();if(!response.ok)throw new Error(value.error);return value;}
 useEffect(()=>{let alive=true;const poll=async()=>{try{const result=await api();if(alive){setRun(result.run);setLoaded(true);}}catch{};};void poll();const timer=setInterval(poll,1800);return()=>{alive=false;clearInterval(timer);};},[identity,lane]);
 useEffect(()=>{if(autoStart&&loaded&&!autoStarted.current){autoStarted.current=true;if(!run)void produce(true);}},[autoStart,loaded]);
 async function produce(fresh:boolean){if(busy)return;setBusy(true);onBusy(true);try{
  if(!identity)throw new Error("请先填写制作资料");
  if(!fresh){await api({resume:true});}else{
   await projectStorage(lane,snapshot());operation.current??=crypto.randomUUID();
   await api({operationId:operation.current,regenerate:true,stock:useStock,stockProvider:stock});
  }
  setNotice("已加入后台制作队列，关闭页面后仍会继续");const result=await api();setRun(result.run);
 }catch(error){setNotice((error as Error).message);}finally{setBusy(false);onBusy(false);}}
 const pending=run&&(["pending","running"].includes(run.status)||run.status==="queued"&&run.renderStatus==="running"),failed=run&&["failed","interrupted"].includes(run.renderStatus??run.status);
 return <section className="fields flush"><h2>{uiText("全流程制作")}</h2><p className="hint">{uiText("依据当前资料生成脚本、评审改写、匹配免费素材，再合成口播、成片与剪映草稿。")}</p><label>{uiText("自动匹配免费素材")}<input disabled={busy||pending} type="checkbox" checked={useStock} onChange={event=>setUseStock(event.target.checked)}/></label>{useStock&&<label>{uiText("素材源")}<select disabled={busy||pending} aria-label={uiText("素材源")} value={stock} onChange={event=>setStock(event.target.value)}><option value="openverse">Openverse</option><option value="wikimedia">Wikimedia Commons</option></select></label>}
 <button disabled={busy||pending} onClick={()=>{if(run&&!["pending","running"].includes(run.status))operation.current=undefined;void produce(true);}}>{busy||pending?uiText("正在制作…"):uiText("开始全流程制作")}</button>
 {run&&<div className="pipeline-progress" role="status"><b>{uiText(({prepare:"正在准备项目",script:"正在生成脚本",judge:"正在评审脚本",assets:"正在匹配画面",publish:"正在保存制作版本",queue:"正在加入合成队列",queued:"正在配音与合成"} as Record<string,string>)[run.stage]??run.stage)}</b>{run.error&&<p>{uiText(run.error)}</p>}{run.renderStatus==="done"&&<button onClick={queued}>{uiText("查看交付成片")}</button>}</div>}
 {failed&&<button disabled={busy} onClick={()=>void produce(false)}>{uiText("从断点继续")}</button>}{pending&&run.status!=="queued"&&<button disabled={busy} onClick={async()=>{try{await api({cancel:true});setRun((await api()).run);}catch(error){setNotice((error as Error).message);}}}>{uiText("停止剩余制作步骤")}</button>}
 <small role="status">{uiText(notice)}</small></section>;
}
