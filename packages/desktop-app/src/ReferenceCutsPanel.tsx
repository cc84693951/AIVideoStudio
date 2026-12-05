import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
export type ReferenceWorkflowProps = {
    lane: ScenarioType;
    projectId: string;
    prepare: () => Promise<boolean>;
    refresh: () => Promise<void>;
    begin: () => void;
    finish: () => void;
};
export function ReferenceCutsPanel({ lane, projectId, prepare, refresh, begin, finish, analyzedReference }: {
    analyzedReference?: string;
} & ReferenceWorkflowProps) {
    const [data, setData] = useState<any>({ shots: [] }), [assets, setAssets] = useState<any[]>([]), [drafts, setDrafts] = useState<Record<string, {
        description?: string;
        productImage?: string;
    }>>({}), [from, setFrom] = useState(""), [last, setLast] = useState(""), [assetId, setAssetId] = useState(""), [clipUrl, setClipUrl] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const [pendingLocks, setPendingLocks] = useState<Record<string, boolean>>({});
    const base = SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId), suffix = "?lane=" + lane;
    async function request(action: string, method = "GET", body?: any) {
        const r = await fetch(base + "/" + action + suffix, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const value = await r.json();
        if (!r.ok)
            throw new Error(value.error ?? "参考镜头操作失败");
        return value;
    }
    async function load() {
        const [next, takes] = await Promise.all([request("reference-cuts"), request("assets")]);
        setData(next);
        setAssets(takes);
        setFrom(previous => next.shots.some((s: any) => s.shotId === previous) ? previous : next.shots[0]?.shotId ?? "");
        setLast(previous => next.shots.some((s: any) => s.shotId === previous) ? previous : next.shots.at(-1)?.shotId ?? "");
        setAssetId(previous => takes.some((a: any) => a.id === previous) ? previous : "");
    }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [projectId, lane]);
    async function perform(operation: () => Promise<void>) {
        setBusy(true);
        begin();
        try {
            if (!await prepare())
                return;
            await operation();
            await refresh();
            await load();
            setDrafts({});
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            finish();
            setBusy(false);
        }
    }
    function edit(action: string, values: any, success: string) { return perform(async () => { await request("reference-cuts", "PATCH", { scriptId: data.scriptId, action, ...values }); setNotice(success); }); }
    function lock(shotId: string, locked: boolean) {
        setPendingLocks(previous => ({ ...previous, [shotId]: locked }));
        void edit("lock", { shotId, locked }, locked ? "已锁定参考镜头" : "已解锁参考镜头").finally(() => setPendingLocks(previous => { const next = { ...previous }; delete next[shotId]; return next; }));
    }
    const videoTakes = assets.filter(asset => asset.timelineShotId === from && asset.selected && /\.(mp4|webm|mov|m4v)$/i.test(asset.localFile));
    return <section className="fields reference-cuts"><h2>{uiText("参考镜头时间线")}</h2>
  {!data.shots.length && <button disabled={busy || !analyzedReference} onClick={() => perform(async () => { await request("reference-cuts", "POST", { reference: analyzedReference }); setNotice("已按服务端切点建立参考镜头"); })}>{uiText("建立参考镜头时间线")}</button>}
  {!!data.shots.length && <><small>{uiText("版本 ")}{data.scriptId} · {data.shots.length}{uiText(" 镜头")}</small><button disabled={busy || !!Object.keys(drafts).length} onClick={() => edit("duplicate", {}, "已复制独立的参考镜头版本")}>{uiText("复制参考镜头版本")}</button>
   {data.shots.map((shot: any, index: number) => {
                const cut = shot.referenceCut, draft = drafts[shot.shotId] ?? {};
                return <div className="delivery reference-cut-row" aria-label={uiText("参考镜头 ") + (index + 1)} key={shot.shotId}>
    <strong>{index + 1} · {cut.start.toFixed(2)}—{cut.end.toFixed(2)}{uiText(" 秒")}</strong>
    <label className="checkbox"><input aria-label={uiText("锁定参考镜头")} type="checkbox" checked={pendingLocks[shot.shotId] ?? cut.locked} disabled={busy || !!drafts[shot.shotId]} onChange={e => lock(shot.shotId, e.target.checked)}/>{uiText("锁定此镜头")}</label>
    <label>{uiText("参考镜头描述")}<textarea aria-label={uiText("参考镜头描述")} value={draft.description ?? shot.description ?? ""} disabled={busy || cut.locked} onChange={e => setDrafts(previous => ({ ...previous, [shot.shotId]: { ...previous[shot.shotId], description: e.target.value } }))}/></label>
    <label>{uiText("参考镜头商品图")}<select aria-label={uiText("参考镜头商品图")} value={draft.productImage ?? cut.productImage} disabled={busy || cut.locked} onChange={e => setDrafts(previous => ({ ...previous, [shot.shotId]: { ...previous[shot.shotId], productImage: e.target.value } }))}>{(data.projectImages ?? []).map((image: any) => <option key={image.file} value={image.file}>{image.name}</option>)}</select></label>
    <button disabled={busy || cut.locked || !drafts[shot.shotId]} onClick={() => edit("edit", { shotId: shot.shotId, description: draft.description ?? shot.description, productImage: draft.productImage ?? cut.productImage }, "已保存参考镜头修改")}>{uiText("保存参考镜头描述")}</button>
    {cut.segment && <small>{uiText("视频源起点：")}{cut.segment.offset.toFixed(2)}{uiText(" 秒")}</small>}
   </div>;
            })}
   <details><summary>{uiText("让一个视频覆盖连续参考镜头")}</summary><p className="hint">{uiText("先为起始镜头采用一个足够长的视频，再选择连续镜头范围。每镜使用同一视频对应的源时间。")}</p>
    <label>{uiText("范围起始镜头")}<select aria-label={uiText("参考覆盖起始镜头")} value={from} onChange={e => { setFrom(e.target.value); setAssetId(""); }}>{data.shots.map((s: any, i: number) => <option key={s.shotId} value={s.shotId}>{i + 1}</option>)}</select></label>
    <label>{uiText("范围结束镜头")}<select aria-label={uiText("参考覆盖结束镜头")} value={last} onChange={e => setLast(e.target.value)}>{data.shots.map((s: any, i: number) => <option key={s.shotId} value={s.shotId}>{i + 1}</option>)}</select></label>
    <label>{uiText("已采用的视频")}<select aria-label={uiText("参考覆盖视频素材")} value={assetId} onChange={e => setAssetId(e.target.value)}><option value="">{uiText("选择起始镜头已采用的视频")}</option>{videoTakes.map(take => <option key={take.id} value={take.id}>{take.model ?? take.id}</option>)}</select></label>
    <button disabled={busy || !assetId || !!Object.keys(drafts).length} onClick={() => edit("span", { shotId: from, lastShotId: last, assetId }, "已按源时间覆盖连续镜头")}>{uiText("覆盖所选参考镜头")}</button>
   </details>
  </>}
  <h3>{uiText("保存整段复刻成片")}</h3><label>{uiText("模型结果视频地址")}<input aria-label={uiText("整段复刻视频地址")} value={clipUrl} onChange={e => setClipUrl(e.target.value)} placeholder={uiText("完整HTTP视频地址")}/></label>
  <button disabled={busy || !clipUrl.trim()} onClick={() => perform(async () => { await request("replicate/save", "POST", { videoUrl: clipUrl }); setNotice("复刻成片已保存到交付记录"); })}>{uiText("保存整段复刻成片")}</button>
  <output role="status">{uiText(notice)}</output>
 </section>;
}
