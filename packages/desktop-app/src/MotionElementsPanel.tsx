import { DownloadLink } from "./DownloadLink";
import { useState } from "react";
import type { TimelineSpec } from "@platform/contracts";
import { SIDECAR_BASE, studioFetch as fetch } from "./runtime-endpoints";
import { uiText } from "./ui-text";
export function MotionElementsPanel({ timeline, apply }: { timeline: TimelineSpec; apply: (file: string) => void }) {
  const [kind, setKind] = useState("title"), [text, setText] = useState(timeline.title), [subtitle, setSubtitle] = useState(""), [duration, setDuration] = useState(2.5);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [result, setResult] = useState<{ file: string; url: string }>();
  async function create() {
    setBusy(true); setNotice("");
    try {
      const response = await fetch(SIDECAR_BASE + "/v1/production/element", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text, subtitle: kind === "title" ? subtitle : "", duration, aspect: timeline.aspectRatio }) });
      const value = await response.json(); if (!response.ok) throw new Error(value.error); setResult(value); setNotice("动效元素已生成，可预览或用于当前镜头");
    } catch (error) { setNotice((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="fields flush" aria-label={uiText("动效元素")}>
    <h3>{uiText("动效片头与逐字字幕")}</h3>
    <p className="hint">{uiText("先生成独立视频素材，再应用到镜头。")}</p>
    <label>{uiText("动效类型")}<select aria-label={uiText("动效类型")} disabled={busy} value={kind} onChange={e => setKind(e.target.value)}><option value="title">{uiText("动画片头")}</option><option value="caption">{uiText("逐字动态字幕")}</option></select></label>
    <label>{uiText("动效文字")}<textarea aria-label={uiText("动效文字")} maxLength={240} disabled={busy} value={text} onChange={e => setText(e.target.value)}/></label>
    {kind === "title" && <label>{uiText("动效副标题")}<input aria-label={uiText("动效副标题")} maxLength={160} disabled={busy} value={subtitle} onChange={e => setSubtitle(e.target.value)}/></label>}
    <label>{uiText("动效时长（秒）")}<input aria-label={uiText("动效时长（秒）")} type="number" min={.5} max={30} step={.1} disabled={busy} value={duration} onChange={e => setDuration(Number(e.target.value))}/></label>
    <button disabled={busy || !text.trim() || duration < .5 || duration > 30} onClick={() => void create()}>{uiText(busy ? "正在制作动效…" : "生成动效元素")}</button>
    <output role="status">{uiText(notice)}</output>
    {result && <><video src={SIDECAR_BASE + result.url} controls style={{ maxWidth: "100%", maxHeight: 360 }}/><DownloadLink href={SIDECAR_BASE + result.url + "?download=1"} download>{uiText("下载动效视频")}</DownloadLink><button disabled={busy} onClick={() => apply(result.file)}>{uiText("将动效用于当前镜头")}</button></>}
  </section>;
}
