import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
export function AssetReviewPanel({ lane, projectId }: {
    lane: ScenarioType;
    projectId: string;
}) {
    const [data, setData] = useState<any>({ candidates: [], modelStats: [] }), [busy, setBusy] = useState(""), [notice, setNotice] = useState("");
    const url = SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/quality?lane=" + lane;
    async function api(method = "GET", body?: unknown) {
        const response = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const value = await response.json();
        if (!response.ok)
            throw new Error(value.error);
        return value;
    }
    async function load() { setData(await api()); }
    useEffect(() => { void load().catch(() => setData({ candidates: [], modelStats: [] })); }, [lane, projectId]);
    async function act(id: string, work: () => Promise<any>) {
        setBusy(id);
        try {
            await work();
            await load();
            setNotice("质量记录已更新");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy("");
        }
    }
    return <section className="fields asset-review"><h2>{uiText("AI 素材质量评审")}</h2><p className="hint">{uiText("按实际输出与商品参考检查主体、画面和动作。视频检查使用采样帧，并保留人工复核决定。")}</p>
  <button disabled={!!busy} onClick={() => void load().catch(error => setNotice(error.message))}>{uiText("刷新评审素材")}</button><output role="status">{uiText(notice)}</output>
  {!data.candidates.length && <small>{uiText("当前脚本还没有已保存的 AI 素材候选。")}</small>}
  {data.candidates.map((asset: any) => <article className="recipe-card" key={asset.id}>
   <b>{uiText("镜头 ")}{asset.shotId} · {asset.model ?? "AI素材"}{asset.selected ? uiText(" · 当前采用") : ""}</b>
   <button disabled={!!busy} onClick={() => void act(asset.id, () => api("POST", { assetId: asset.id }))}>{busy === asset.id ? uiText("正在评估…") : uiText("评估此候选")}</button>
   {asset.latestReview && <><strong>{asset.latestReview.humanDecision === "accepted" ? uiText("人工通过") : asset.latestReview.humanDecision === "rejected" ? uiText("人工拒绝") : asset.latestReview.report.verdict === "accept" ? uiText("模型建议通过") : asset.latestReview.report.verdict === "reject" ? uiText("模型建议重做") : uiText("需要人工复核")} · {asset.latestReview.report.overall}{uiText(" 分")}</strong><p>{asset.latestReview.report.summary}</p>
    {asset.latestReview.limitations?.map((text: string) => <small key={text}>{text}</small>)}
    <details><summary>{uiText("维度与依据")}</summary>{asset.latestReview.report.dimensions.map((dimension: any) => <div className="delivery" key={dimension.id}><b>{dimension.id} · {dimension.score}</b><p>{dimension.summary}</p>{dimension.evidence.map((e: any, index: number) => <small key={index}>{e.observation}</small>)}</div>)}</details>
    <div className="pair"><button disabled={!!busy} onClick={() => void act(asset.id, () => api("PATCH", { reviewId: asset.latestReview.id, decision: "accepted" }))}>{uiText("人工通过")}</button><button disabled={!!busy} onClick={() => void act(asset.id, () => api("PATCH", { reviewId: asset.latestReview.id, decision: "rejected" }))}>{uiText("人工拒绝")}</button></div>
   </>}
  </article>)}
  {data.modelStats.length > 0 && <details><summary>{uiText("模型评审记录统计")}</summary>{data.modelStats.map((model: any) => <p key={model.model}>{model.model} · {model.reviews}{uiText(" 个候选 · 均分 ")}{model.averageOverall}</p>)}</details>}
 </section>;
}
