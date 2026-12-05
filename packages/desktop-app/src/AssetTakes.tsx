import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
import { RevealFileButton } from "./RevealFileButton";
type Take = {
    id: string;
    timelineShotId: string;
    filePath: string;
    localFile: string;
    type: string;
    lastFrameUrl?: string;
    model?: string;
    originalUrl?: string;
    sourceFormat?: string;
    createdAt: string;
};
export function AssetTakes({ lane, projectId, shotId, currentFile, apply, refreshKey }: {
    lane: ScenarioType;
    projectId: string;
    shotId: string;
    currentFile?: string;
    apply: (file: string) => void;
    refreshKey?: number;
}) {
    const [takes, setTakes] = useState<Take[]>([]), [source, setSource] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const route = SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/assets?lane=" + lane;
    async function load() {
        const response = await fetch(route);
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error);
        setTakes(data);
    }
    useEffect(() => { void load().catch(() => setTakes([])); }, [lane, projectId, refreshKey]);
    async function save() {
        setBusy(true);
        setNotice("正在保存素材候选…");
        try {
            const response = await fetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shotId, sourceUrl: source.trim(), type: "user_upload", select: false }) });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            apply(data.localFile);
            await load();
            setNotice("已保存候选并用于当前镜头，保存项目可保留此次选择");
            setSource("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const items = takes.filter(take => take.timelineShotId === shotId);
    return <section className="fields"><h2>{uiText("镜头素材候选")}</h2><p className="hint">{uiText("保留同一镜头的不同素材版本，可以随时切换。")}</p>
  <label>{uiText("素材路径或图片链接")}<input aria-label={uiText("候选素材路径")} value={source} onChange={e => setSource(e.target.value)}/></label>
  <button disabled={busy || !source.trim()} onClick={save}>{uiText("保存为镜头候选")}</button><output role="status">{uiText(notice)}</output>
  {items.map(take => <div className="delivery" key={take.id}>
   {/\.(mp4|webm)$/i.test(take.localFile) ? <video controls preload="metadata" src={SIDECAR_BASE + take.filePath} style={{ width: "100%" }}/> : <img alt={uiText("镜头候选")} src={SIDECAR_BASE + take.filePath} style={{ width: "100%", maxHeight: 200, objectFit: "contain" }}/>}
   <small>{take.model ?? (take.type === "product_image" ? "商品原图" : "本机素材")} · {new Date(take.createdAt).toLocaleString()}</small>
   <button disabled={busy || currentFile === take.localFile} onClick={() => apply(take.localFile)}>{currentFile === take.localFile ? uiText("当前使用") : uiText("使用此候选")}</button><RevealFileButton file={take.localFile}/>
   {take.originalUrl && <DownloadLink download href={SIDECAR_BASE + take.originalUrl}>{uiText("下载原始")}{take.sourceFormat?.toUpperCase()}{uiText("文件")}</DownloadLink>}
   {take.lastFrameUrl && <details><summary>{uiText("视频末帧")}</summary><img alt={uiText("视频末帧")} src={SIDECAR_BASE + take.lastFrameUrl} style={{ width: "100%" }}/></details>}
  </div>)}
 </section>;
}
