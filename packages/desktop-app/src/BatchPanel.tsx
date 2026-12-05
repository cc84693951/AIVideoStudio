import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import {navigateStudio} from "./navigation";
import { uiText } from "./ui-text";
import { savedTimeline } from "./project-timeline";
import { useEffect,useRef, useState } from "react";
import { exportPicture, projectLibrary, projectStorage, type Delivery, type Lane, } from "./workspace";
interface QueueItem {
    id: string;
    title: string;
    status: string;
    error?: string;
    lane: Lane;
    batchId: string;
    result?: {
        mp4Path: string;
        zipArchivePath?: string;
    };
}
const names: Record<string, string> = {
    pending: "等待合成",
    running: "正在合成",
    succeeded: "已完成",
    failed: "失败",
    interrupted: "中断",
    cancelled: "已取消",
};
export function BatchPanel({ lane, open, token }: {
    token?:string;
    lane: Lane;
    open: (delivery: Delivery) => void;
}) {
    const [projects, setProjects] = useState<{
        key: string;
        name: string;
    }[]>([]);
    const [selected, setSelected] = useState<string[]>([]);
    const [items, setItems] = useState<QueueItem[]>([]);
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);
    const [production,setProduction]=useState<any[]>([]),[regenerate,setRegenerate]=useState(true),[fillStock,setFillStock]=useState(true),[diversify,setDiversify]=useState(true),[quality,setQuality]=useState("standard");
    const operation=useRef<string|undefined>(undefined);
    async function fullRequest(method="GET",body?:any){
      const response=await fetch(SIDECAR_BASE + "/api/batch?kind=production&lane="+lane,{method,headers:body?{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})}:undefined,body:body?JSON.stringify(body):undefined});
      const value=await response.json();if(!response.ok)throw new Error(value.error);if(method==="GET")setProduction(value);return value;
    }
    useEffect(()=>{operation.current=undefined;},[selected.join("|"),regenerate,fillStock,diversify,quality,lane]);
    async function produceAll(){if(busy)return;setBusy(true);try{
      operation.current??=crypto.randomUUID();await fullRequest("POST",{operationId:operation.current,lane,projectKeys:selected,regenerate,stock:fillStock,stockProvider:"all",preferredType:"auto",diversify,composeOptions:{quality}});await fullRequest();setNotice("批量全成片已在后台登记，关闭页面后仍会继续");
    }catch(error){setNotice((error as Error).message);}finally{setBusy(false);}}
    async function request(method = "GET", body?: unknown) {
        const response = await fetch(SIDECAR_BASE + "/v1/batch", {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error);
        setItems(result.filter((item: QueueItem) => item.lane === lane));
    }
    useEffect(() => {
        let live = true;
        void projectLibrary(lane).then((result) => {
            if (live)
                setProjects(result);
        });
        const poll = () => Promise.all([request(),fullRequest()]).catch((error) => {
            if (live)
                setNotice(error.message);
        });
        void poll();
        const timer = setInterval(poll, 3000);
        return () => {
            live = false;
            clearInterval(timer);
        };
    }, [lane]);
    async function add() {
        setBusy(true);
        try {
            const jobs = [];
            for (const key of selected) {
                let project = await projectStorage(lane, undefined, key);
                if (!project)
                    throw new Error("所选项目已不存在");
                const identity=project.sku?.skuId??project.topic?.projectId;
                const route=SIDECAR_BASE + "/api/project/"+encodeURIComponent(identity!);
                const checked=await fetch(route+"/script-judge?lane="+lane,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scriptId:"current",autoApply:true})});
                const result=await checked.json();if(!checked.ok)throw new Error(result.error);
                const restored=await fetch(route+"?lane="+lane);const saved=await restored.json();if(!restored.ok)throw new Error(saved.error);project=saved.snapshot;
                jobs.push({
                    timeline: savedTimeline(project!, lane),
                    foreground: await exportPicture(project!.foreground),
                    background: await exportPicture(project!.background),
                });
            }
            await request("POST", { items: jobs });
            setNotice("已加入本机合成队列");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush batch-manager"><div className="batch-selection">
      <h2>{uiText("批量合成已保存项目")}</h2>
      {!projects.length && <p>{uiText("先保存需要合成的项目。")}</p>}
      {projects.map((project) => (<label key={project.key} className="check-label">
          <input type="checkbox" checked={selected.includes(project.key)} onChange={(event) => setSelected(event.target.checked
                ? [...selected, project.key]
                : selected.filter((key) => key !== project.key))}/>
          {project.name}
        </label>))}
      <fieldset className="batch-production-options" disabled={busy}><legend>{uiText("一键批量全成片")}</legend><label className="check-label"><input type="checkbox" checked={regenerate} onChange={event=>setRegenerate(event.target.checked)}/>{uiText("重新生成脚本")}</label><label className="check-label"><input type="checkbox" checked={fillStock} onChange={event=>setFillStock(event.target.checked)}/>{uiText("自动匹配免费素材")}</label><label className="check-label"><input type="checkbox" checked={diversify} onChange={event=>setDiversify(event.target.checked)}/>{uiText("轮换脚本风格与开场，减少同质化")}</label><label>{uiText("批量输出画质")}<select aria-label={uiText("批量输出画质")} value={quality} onChange={event=>setQuality(event.target.value)}><option value="fast">{uiText("快速预览")}</option><option value="standard">{uiText("标准画质")}</option><option value="hd">{uiText("高画质")}</option></select></label><button disabled={!selected.length} onClick={()=>void produceAll()}>{uiText("开始批量全成片")}</button></fieldset>
      <button disabled={busy || !selected.length} onClick={add}>
        {busy ? uiText("正在入队…") : uiText("加入合成队列")}
      </button>
      <small role="status">{uiText(notice)}</small>
      </div><div className="batch-history"><h2>{uiText("制作进度与历史")}</h2>{!production.length&&!items.length&&<p className="batch-empty">{uiText("创建批次后，进度和成片会保存在这里。")}</p>}
      {production.map(batch=><section key={batch.id} className="production-batch" aria-label={uiText("全成片批次 ")+batch.id}><header><b>{uiText("批量全成片")} · {batch.completed}/{batch.items.length}</b><small>{uiText(({running:"正在制作",done:"已完成",attention:"需要处理",cancelled:"已停止"} as any)[batch.status]??batch.status)}</small></header>{batch.items.map((item:any)=><article className="delivery" key={item.runId}><strong>{item.title}</strong><small>{uiText(({pending:"等待制作",running:"正在制作",queued:"等待合成",rendering:"正在合成",done:"已完成",failed:"失败",interrupted:"中断",cancelled:"已取消"} as any)[item.status]??item.status)}{item.style&&<> · {uiText(item.style)}</>}{item.hook&&<> · {uiText(item.hook)}</>}</small>{item.error&&<p>{uiText(item.error)}</p>}<button onClick={()=>navigateStudio("/project/"+encodeURIComponent(item.projectId)+"/video?lane="+lane)}>{uiText("打开制作项目")}</button>{item.delivery?.mp4Path&&<div className="row"><DownloadLink download href={SIDECAR_BASE + "/api/output/"+encodeURIComponent(item.delivery.mp4Path)}>{uiText("下载视频")}</DownloadLink>{item.delivery.zipArchivePath&&<DownloadLink download href={SIDECAR_BASE + "/api/output/"+encodeURIComponent(item.delivery.zipArchivePath)}>{uiText("下载剪映草稿")}</DownloadLink>}</div>}</article>)}<div className="row">{batch.status==="attention"&&!batch.stopped&&<button disabled={busy} onClick={async()=>{try{await fullRequest("PATCH",{kind:"production",id:batch.id,action:"resume"});await fullRequest();}catch(error){setNotice((error as Error).message);}}}>{uiText("继续上次批次")}</button>}{["running","attention"].includes(batch.status)&&<button disabled={busy} onClick={async()=>{try{await fullRequest("PATCH",{kind:"production",id:batch.id,action:"cancel"});await fullRequest();}catch(error){setNotice((error as Error).message);}}}>{uiText("停止剩余项目")}</button>}</div></section>)}
      {items.filter(item=>!production.some(batch=>batch.items.some((project:any)=>project.jobs?.some((job:any)=>job.id===item.id)))).map((item) => (<div key={item.id} className="delivery">
          <b>{item.title}</b>
          <span>{uiText(names[item.status] ?? item.status)}</span>
          {item.error && <small>{item.error}</small>}
          {item.result && (<>
              <input readOnly aria-label={item.title + uiText(" 成片路径")} value={item.result.mp4Path}/>
              <button onClick={() => open({
                    title: item.title,
                    mp4Path: item.result!.mp4Path,
                    zipArchivePath: item.result!.zipArchivePath ?? "",
                })}>{uiText("查看交付成片")}</button>
            </>)}
          {["pending", "failed", "interrupted"].includes(item.status) && (<button onClick={() => request("PATCH", {
                    id: item.id,
                    action: item.status === "pending" ? "cancel" : "retry",
                }).catch((error) => setNotice(error.message))}>
              {item.status === "pending" ? uiText("取消等待") : uiText("重新合成")}
            </button>)}
        </div>))}
    </div></section>);
}
