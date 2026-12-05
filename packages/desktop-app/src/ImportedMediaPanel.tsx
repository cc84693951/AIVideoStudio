import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
import { RevealFileButton } from "./RevealFileButton";
const base = SIDECAR_BASE;
const emptyPlan = { version: 1, removedWordIds: [] as string[], removeSilence: false, silencePaddingMs: 120, wordPaddingMs: 25, burnSubtitles: true, captionReplacements: [] as {
        wordIds: string[];
        text: string;
    }[] };
export function ImportedMediaPanel({ lane, projectId, apply }: {
    lane: ScenarioType;
    projectId: string;
    apply: (file: string) => void;
}) {
    const [sources, setSources] = useState<any[]>([]), [selected, setSelected] = useState(""), [inspect, setInspect] = useState<any>(), [plan, setPlan] = useState<any>(emptyPlan), [draftBase, setDraftBase] = useState(0);
    const [offset, setOffset] = useState(0), [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [preview, setPreview] = useState<any>(), [query, setQuery] = useState(""), [clips, setClips] = useState<any[]>([]);
    const operation = useRef<string | undefined>(undefined), selection = useRef(selected);
    selection.current = selected;
    const route = "/api/project/" + encodeURIComponent(projectId), params = "?lane=" + lane;
    async function request(path: string, body?: any) {
        const response = await fetch(base + path, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error ?? "操作失败");
        return data;
    }
    async function load() { const data = await request(route + "/media" + params); setSources(data.sources); setSelected(current => data.sources.some((source: any) => source.id === current) ? current : data.sources[0]?.id ?? ""); }
    async function loadEdit(reset = false, page = offset, id = selected) {
        if (!id)
            return;
        const data = await request(route + "/media/" + id + "/edit" + params + "&offset=" + page + "&limit=100");
        if (selection.current !== id)
            return;
        setInspect(data);
        if (reset) {
            setPlan(data.latestPlan ?? emptyPlan);
            setDraftBase(data.latestRevision);
            setPreview(undefined);
            operation.current = undefined;
        }
    }
    useEffect(() => { setSelected(""); setInspect(undefined); setSources([]); void load().catch(() => setNotice("请先保存项目，再导入素材。")); }, [lane, projectId]);
    useEffect(() => {
        setInspect(undefined);
        setPlan(emptyPlan);
        setDraftBase(0);
        setOffset(0);
        setPreview(undefined);
        setClips([]);
        if (selected)
            void loadEdit(true, 0, selected).catch(error => setNotice(error.message));
    }, [selected]);
    const active = sources.find(source => source.id === selected);
    const running = sources.some(source => source.status === "transcribing" || source.edits.some((edit: any) => ["queued", "rendering"].includes(edit.status)));
    useEffect(() => {
        if (!running)
            return;
        const timer = setInterval(() => { void load().then(() => loadEdit()).catch(error => setNotice(error.message)); }, 1000);
        return () => clearInterval(timer);
    }, [running, selected, offset, lane, projectId]);
    function change(patch: any) { setPlan((previous: any) => ({ ...previous, ...patch })); setPreview(undefined); operation.current = undefined; }
    async function action(work: () => Promise<void>) {
        setBusy(true);
        try {
            await work();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function upload(file?: File) {
        if (!file)
            return;
        if (file.size > 1024 * 1024 * 1024) {
            setNotice("导入视频不能超过1GB");
            return;
        }
        await action(async () => {
            setNotice("正在导入并检查视频…");
            const response = await fetch(base + route + "/media" + params, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            await load();
            setSelected(data.source.id);
            setNotice("视频已保存在项目中");
        });
    }
    async function transcribe() {
        await action(async () => { await request(route + "/media/" + selected + "/transcript" + params, {}); setNotice("已开始本机转写，关闭后可手动恢复"); await load(); await loadEdit(); });
    }
    async function edit(kind: "preview" | "apply") {
        await action(async () => {
            const operationId = kind === "apply" ? (operation.current ??= crypto.randomUUID()) : undefined;
            const result = await request(route + "/media/" + selected + "/edit" + params, { action: kind, baseRevision: draftBase, operationId, plan });
            setPreview(result.proposal);
            if (kind === "apply") {
                setDraftBase(result.edit.revision);
                setNotice("剪辑版本 R" + result.edit.revision + " 已提交");
                operation.current = undefined;
                await load();
                await loadEdit();
            }
            else
                setNotice(result.proposal.conflict ? "版本已变化，请载入最新计划后修改" : "预演完成，尚未输出视频");
        });
    }
    async function exportTimeline(format: string) {
        await action(async () => {
            const data = await request(route + "/media/" + selected + "/timeline" + params, { format, plan, revision: draftBase, inline: true });
            const url = URL.createObjectURL(new Blob([data.content], { type: data.mimeType })), anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = data.fileName;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setNotice("已导出 " + format.toUpperCase() + " 时间线");
        });
    }
    const words = inspect?.transcript?.words ?? [], edits = active?.edits ?? [];
    return <section className="fields imported-media">
  <div className="media-heading"><div><h2>{uiText("按文字剪辑视频")}</h2><p className="hint">{uiText("导入原片，在本机转写，选择保留的词语与片段后输出。")}</p></div>
   <label className="media-import-button">{uiText("导入视频")}<input aria-label={uiText("导入原始视频")} type="file" accept=".mp4,.mov,.webm,.mkv,.m4v" disabled={busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }}/></label>
  </div>
  <output role="status">{uiText(notice)}</output>
  {!sources.length && <div className="media-empty">{uiText("选择 MP4、MOV、WebM、MKV 或 M4V。每个视频最长两小时、最大1GB。")}</div>}
  {!!sources.length && <div className="media-layout">
   <div className="media-sources">{sources.map(source => <button key={source.id} className={selected === source.id ? "active" : ""} onClick={() => setSelected(source.id)}><b>{source.originalName}</b><small>{(source.duration / 1000).toFixed(1)}{uiText(" 秒 · ")}{source.status === "ready" ? uiText("转写完成") : source.status === "transcribing" ? uiText("正在转写") : source.status === "failed" ? uiText("转写中断") : uiText("待转写")}</small></button>)}</div>
   <div className="media-document">{active && <>
    <video key={active.id} controls preload="metadata" src={base + active.url} className="imported-video"/>
    {active.error && <p className="error">{active.error}</p>}
    {active.status !== "ready" && <button disabled={busy || active.status === "transcribing"} onClick={transcribe}>{active.status === "transcribing" ? uiText("本机正在识别…") : active.status === "failed" ? uiText("从断点继续转写") : uiText("开始本机转写")}</button>}
    {active.status === "transcribing" && <button disabled={busy} onClick={()=>void action(async()=>{await request(route+"/media/"+selected+"/transcript"+params,{action:"cancel"});await load();await loadEdit();setNotice("转写已取消，已完成分块会保留");})}>{uiText("取消转写")}</button>}
    {active.status !== "ready" && <small>{uiText("每30秒保存识别进度；取消或关闭后可从已完成分块继续。")}</small>}
    {inspect?.transcript && <>
     <div className="media-heading"><h3>{uiText("文字稿 · ")}{inspect.transcript.totalWords}{uiText(" 个词")}</h3><button disabled={busy} onClick={() => void loadEdit(true)}>{uiText("载入最新计划")}</button></div>
     <div className="pair"><label className="check-field"><input type="checkbox" checked={plan.removeSilence} onChange={e => change({ removeSilence: e.target.checked })}/>{uiText("移除静音")}</label><label className="check-field"><input type="checkbox" checked={plan.burnSubtitles} onChange={e => change({ burnSubtitles: e.target.checked })}/>{uiText("烧录字幕")}</label></div>
     <div className="transcript-words">{words.map((word: any) => {
                        const replacement = plan.captionReplacements?.find((entry: any) => entry.wordIds.length === 1 && entry.wordIds[0] === word.id);
                        return <div className={"transcript-word " + (plan.removedWordIds.includes(word.id) ? "removed" : "")} key={word.id}>
       <label><input aria-label={uiText("移除词语 ") + word.text} type="checkbox" checked={plan.removedWordIds.includes(word.id)} onChange={e => change({ removedWordIds: e.target.checked ? [...plan.removedWordIds, word.id] : plan.removedWordIds.filter((id: string) => id !== word.id) })}/><span>{word.start.toFixed(2)}–{word.end.toFixed(2)}</span></label>
       <input aria-label={uiText("校对词语 ") + word.text} value={replacement?.text ?? word.text} onChange={e => change({ captionReplacements: [...(plan.captionReplacements ?? []).filter((entry: any) => !entry.wordIds.includes(word.id)), ...(e.target.value === word.text ? [] : [{ wordIds: [word.id], text: e.target.value }])] })}/>
      </div>;
                    })}</div>
     <div className="media-heading"><button disabled={offset === 0 || busy} onClick={() => { const next = Math.max(0, offset - 100); setOffset(next); void loadEdit(false, next); }}>{uiText("上一页")}</button><small>{uiText("第 ")}{Math.floor(offset / 100) + 1}{uiText(" 页 · 勾选词语将从输出中移除")}</small><button disabled={!inspect.transcript.hasMore || busy} onClick={() => { const next = offset + 100; setOffset(next); void loadEdit(false, next); }}>{uiText("下一页")}</button></div>
     {plan.sourceRange && <small>{uiText("保留原片 ")}{plan.sourceRange.start.toFixed(2)}–{plan.sourceRange.end.toFixed(2)}{uiText(" 秒 ")}<button onClick={() => change({ sourceRange: undefined })}>{uiText("取消范围")}</button></small>}
     <div className="pair"><button disabled={busy} onClick={() => void edit("preview")}>{uiText("预演剪辑计划")}</button><button className="primary" disabled={busy || !preview || preview.conflict} onClick={() => void edit("apply")}>{uiText("输出剪辑版本")}</button></div>
     {preview && <div className="delivery"><b>{uiText("保留 ")}{preview.summary.outputDuration.toFixed(2)}{uiText(" 秒 · ")}{preview.summary.clips}{uiText(" 个片段")}</b><small>{uiText("基础版本 R")}{draftBase}{uiText(" · 当前版本 R")}{inspect.latestRevision}</small>{preview.conflict && <strong>{uiText("版本已变化，请重新载入计划")}</strong>}</div>}
     <div className="media-heading">{["otio", "edl", "csv"].map(format => <button disabled={busy} key={format} onClick={() => void exportTimeline(format)}>{uiText("导出 ")}{format.toUpperCase()}</button>)}</div>
     <details><summary>{uiText("查找可用片段")}</summary><label>{uiText("关键词")}<input aria-label={uiText("片段关键词")} value={query} onChange={e => setQuery(e.target.value)}/></label><button disabled={busy} onClick={() => void action(async () => { const result = await request(route + "/media/" + selected + "/clips" + params + "&query=" + encodeURIComponent(query)); setClips(result.candidates); })}>{uiText("查找片段")}</button>{clips.map((clip, index) => <div className="delivery" key={clip.id}><small>{clip.label} · {clip.duration.toFixed(1)}{uiText(" 秒")}</small><button onClick={() => { setPlan(clip.plan); setPreview(undefined); operation.current = undefined; }}>{uiText("采用片段 ")}{index + 1}</button></div>)}</details>
    </>}
   </>}</div>
   <div className="media-revisions"><h3>{uiText("剪辑版本")}</h3>{edits.map((edit: any) => <div className="delivery" key={edit.id}><b>R{edit.revision} · {edit.label}</b><small>{({ queued: "等待输出", rendering: "正在输出", done: "已完成", failed: "失败", interrupted: "已中断", canceled: "已取消" } as any)[edit.status] ?? edit.status}</small>{edit.error && <small>{edit.error}</small>}
    {edit.result && <><video controls preload="metadata" src={base + edit.result.videoUrl} style={{ width: "100%" }}/><button onClick={() => apply(edit.result.file)}>{uiText("用于当前镜头")}</button><RevealFileButton file={edit.result.file}/></>}
    {["queued", "rendering", "failed", "interrupted", "canceled"].includes(edit.status) && <button disabled={busy} onClick={() => void action(async () => { await request(route + "/media/" + selected + "/edit" + params, { action: ["queued", "rendering"].includes(edit.status) ? "cancel" : "retry", editId: edit.id }); await load(); })}>{["queued", "rendering"].includes(edit.status) ? uiText("取消输出") : uiText("重试此版本")}</button>}
   </div>)}</div>
  </div>}
 </section>;
}
