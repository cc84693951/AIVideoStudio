import { DownloadLink } from "./DownloadLink";
import {SIDECAR_BASE} from "./runtime-endpoints";
import {useState} from "react";
import {StudioSidebar} from "./StudioSidebar";
import {BatchPanel} from "./BatchPanel";
import {uiText} from "./ui-text";
import {navigateStudio} from "./navigation";
import type {Delivery,Lane} from "./workspace";
export function BatchWorkspace({lane,token}:{lane:Lane;token?:string}){
 const [preview,setPreview]=useState<Delivery>();const base=SIDECAR_BASE + "/api/output/";
 return <div className="project-shell batch-workspace"><StudioSidebar/><main className="batch-workspace-main"><header><div><h1>{uiText("批量任务")}</h1><p>{uiText("选择已保存项目，后台逐件制作，随时回来查看进度与成片。")}</p></div><div className="batch-lane-tabs"><button aria-pressed={lane==="commerce"} onClick={()=>navigateStudio("/batch?lane=commerce")}>{uiText("商品视频")}</button><button aria-pressed={lane==="topic"} onClick={()=>navigateStudio("/batch?lane=topic")}>{uiText("主题视频")}</button></div></header><BatchPanel key={lane} lane={lane} token={token} open={setPreview}/></main>{preview&&<div className="batch-preview-backdrop"><section role="dialog" aria-modal="true" aria-label={uiText("成片预览")}><header><h2>{preview.title}</h2><button onClick={()=>setPreview(undefined)}>{uiText("关闭")}</button></header><video src={base+encodeURIComponent(preview.mp4Path)} controls autoPlay/><DownloadLink download href={base+encodeURIComponent(preview.mp4Path)}>{uiText("下载视频")}</DownloadLink></section></div>}</div>;
}
