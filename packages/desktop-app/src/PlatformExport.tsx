import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
const platforms: Record<string, {
    name: string;
    ratio: string;
}> = { douyin: { name: "抖音", ratio: "9:16" }, kuaishou: { name: "快手", ratio: "9:16" }, xiaohongshu: { name: "小红书", ratio: "3:4" }, shipinhao: { name: "视频号", ratio: "9:16" }, tiktok: { name: "TikTok", ratio: "9:16" }, reels: { name: "Reels", ratio: "9:16" }, shorts: { name: "Shorts", ratio: "9:16" } };
export function PlatformExport({ source }: {
    source: string;
}) {
    const [mode, setMode] = useState("blur"), [positionX, setPositionX] = useState(.5), [positionY, setPositionY] = useState(.5), [previewPlatform, setPreviewPlatform] = useState("douyin"), [time, setTime] = useState(0), [selected, setSelected] = useState(["douyin"]), [image, setImage] = useState(""), [results, setResults] = useState<Record<string, any>>({}), [busy, setBusy] = useState(false), [status, setStatus] = useState("");
    const controller = useRef<AbortController | undefined>(undefined), root = useRef<HTMLDivElement>(null);
    useEffect(() => { controller.current?.abort(); setImage(""); setResults({}); setStatus(""); }, [source, mode, positionX, positionY]);
    useEffect(() => { setImage(""); }, [time, previewPlatform]);
    useEffect(() => () => controller.current?.abort(), []);
    const input = (platform: string) => ({ source, ratio: platforms[platform].ratio, framing: { mode, positionX, positionY }, previewTime: time });
    async function send(platform: string, preview: boolean, signal: AbortSignal) {
        const response = await fetch(SIDECAR_BASE + "/v1/render/platform" + (preview ? "/preview" : ""), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input(platform)), signal });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error ?? "平台导出失败");
        return result;
    }
    async function preview() {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            const result = await send(previewPlatform, true, owned.signal);
            setImage(result.preview ?? result.image);
            setStatus("实际采样 " + result.previewTime.toFixed(2) + " 秒 · " + platforms[previewPlatform].name + " " + result.size.width + "×" + result.size.height);
        }
        catch (error) {
            setStatus(owned.signal.aborted ? "已取消预览" : (error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function batch(targets = selected) {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            for (const platform of targets) {
                if (owned.signal.aborted)
                    break;
                setResults(previous => ({ ...previous, [platform]: { status: "running" } }));
                try {
                    const result = await send(platform, false, owned.signal);
                    setResults(previous => ({ ...previous, [platform]: { ...result, status: "done" } }));
                }
                catch (error) {
                    setResults(previous => ({ ...previous, [platform]: { status: owned.signal.aborted ? "cancelled" : "failed", error: (error as Error).message } }));
                    if (owned.signal.aborted)
                        break;
                }
            }
            setStatus(owned.signal.aborted ? "导出已取消，已完成的文件可继续下载" : "所选平台已处理完成");
        }
        finally {
            setBusy(false);
        }
    }
    return <div className="fields flush platform-export" ref={root}><h3>{uiText("多平台导出")}</h3><p className="hint">{uiText("本面板固定使用这条成片。先预览构图，再选择目标平台。")}</p><fieldset className="fields flush" disabled={busy}>
  <label>{uiText("构图方式")}<select aria-label={uiText("平台导出构图")} value={mode} onChange={e => setMode(e.target.value)}><option value="blur">{uiText("模糊背景 · 完整保留")}</option><option value="fit">{uiText("黑边留白 · 完整保留")}</option><option value="crop">{uiText("满屏裁切")}</option></select></label>
  {mode === "crop" && <div className="pair"><label>{uiText("水平裁切位置")}<input aria-label={uiText("水平裁切位置")} type="range" min={0} max={1} step={.01} value={positionX} onChange={e => setPositionX(Number(e.target.value))}/><output>{positionX}</output></label><label>{uiText("垂直裁切位置")}<input aria-label={uiText("垂直裁切位置")} type="range" min={0} max={1} step={.01} value={positionY} onChange={e => setPositionY(Number(e.target.value))}/><output>{positionY}</output></label></div>}
  <div className="pair"><label>{uiText("预览平台")}<select aria-label={uiText("导出预览平台")} value={previewPlatform} onChange={e => setPreviewPlatform(e.target.value)}>{Object.entries(platforms).map(([id, platform]) => <option key={id} value={id}>{platform.name} · {platform.ratio}</option>)}</select></label><label>{uiText("预览秒数")}<input aria-label={uiText("导出预览秒数")} type="number" min={0} step={.1} value={time} onChange={e => setTime(Number(e.target.value))}/></label></div><div className="row"><button onClick={() => {
            const video = root.current?.closest(".delivery")?.querySelector("video");
            if (video)
                setTime(video.currentTime);
            else
                setStatus("请先播放这条成片，或直接输入预览秒数");
        }}>{uiText("使用播放位置")}</button><button onClick={preview}>{uiText("预览构图")}</button></div>
  <div className="platform-targets">{Object.entries(platforms).map(([id, platform]) => <label key={id} className="checkbox"><input aria-label={uiText("导出到") + platform.name} type="checkbox" checked={selected.includes(id)} onChange={e => setSelected(previous => e.target.checked ? [...previous, id] : previous.filter(value => value !== id))}/>{platform.name} · {platform.ratio}</label>)}</div><button disabled={!selected.length} onClick={() => batch()}>{uiText("导出所选平台")}</button>
 </fieldset>{busy && <button onClick={() => controller.current?.abort()}>{uiText("取消平台导出")}</button>}{image && <img alt={uiText("平台导出构图预览")} src={image} style={{ maxWidth: "100%", maxHeight: 420, objectFit: "contain" }}/>}<output role="status">{status}</output>
 {Object.entries(results).map(([id, result]) => <div className="delivery" key={id} aria-label={uiText("平台导出结果 ") + uiText(platforms[id].name)}><strong>{uiText(platforms[id].name)} · {uiText(({ running: "正在导出", done: "已完成", failed: "失败", cancelled: "已取消" } as Record<string, string>)[result.status])}</strong>{result.status === "done" ? <DownloadLink download href={SIDECAR_BASE + result.url}>{uiText("下载")}{uiText(platforms[id].name)}{uiText("视频")}</DownloadLink> : result.error && <p>{result.status === "cancelled" ? uiText("用户已取消") : result.error}</p>}{["failed", "cancelled"].includes(result.status) && <button disabled={busy} onClick={() => batch([id])}>{uiText("重试")}{uiText(platforms[id].name)}{uiText("导出")}</button>}</div>)}
 </div>;
}
