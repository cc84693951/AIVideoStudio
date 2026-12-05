import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
export function DeliveryAssets({ source, title }: {
    source: string;
    title: string;
}) {
    const [headline, setHeadline] = useState(title), [time, setTime] = useState(1), [position, setPosition] = useState("center"), [frames, setFrames] = useState(8), [thumbWidth, setThumbWidth] = useState(180), [mode, setMode] = useState("smart"), [proxy, setProxy] = useState(false), [start, setStart] = useState(0), [duration, setDuration] = useState(4), [width, setWidth] = useState(360), [busy, setBusy] = useState(false), [result, setResult] = useState<any>(), [notice, setNotice] = useState("");
    const controller = useRef<AbortController | undefined>(undefined);
    useEffect(() => { controller.current?.abort(); setResult(undefined); }, [source]);
    useEffect(() => () => controller.current?.abort(), []);
    async function create(kind: "cover" | "contact-sheet" | "gif") {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/delivery/asset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, kind, title: headline, time, position, frames, thumbWidth, mode, proxy, startSec: start, durationSec: duration, width }), signal: owned.signal });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            setResult(data);
            setNotice(kind === "contact-sheet" ? "分镜总览已生成，共 " + data.frames + " 帧" : "交付素材已生成");
        }
        catch (error) {
            setNotice(owned.signal.aborted ? "已取消素材生成" : (error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return <section className="fields flush delivery-assets"><h3>{uiText("封面与预览素材")}</h3><fieldset disabled={busy} className="fields flush"><label>{uiText("封面文字")}<input aria-label={uiText("交付封面文字")} value={headline} maxLength={120} onChange={e => setHeadline(e.target.value)}/></label><div className="pair"><label>{uiText("封面取帧（秒）")}<input aria-label={uiText("交付封面取帧")} type="number" min={0} step={.1} value={time} onChange={e => setTime(Number(e.target.value))}/></label><label>{uiText("标题位置")}<select aria-label={uiText("交付封面标题位置")} value={position} onChange={e => setPosition(e.target.value)}><option value="center">{uiText("中部")}</option><option value="upper">{uiText("上部")}</option><option value="lower">{uiText("下部")}</option></select></label></div><button onClick={() => create("cover")}>{uiText("生成封面")}</button>
 <h4>{uiText("分镜总览")}</h4><div className="pair"><label>{uiText("抽帧模式")}<select aria-label={uiText("联系表抽帧模式")} value={mode} onChange={e => setMode(e.target.value)}><option value="smart">{uiText("场景切点优先")}</option><option value="even">{uiText("均匀抽帧")}</option></select></label><label>{uiText("抽帧张数")}<input aria-label={uiText("联系表抽帧张数")} type="number" min={4} max={12} value={frames} onChange={e => setFrames(Number(e.target.value))}/></label><label>{uiText("单帧宽度")}<input aria-label={uiText("联系表单帧宽度")} type="number" min={120} max={320} value={thumbWidth} onChange={e => setThumbWidth(Number(e.target.value))}/></label></div><label className="checkbox"><input aria-label={uiText("生成审片小样")} type="checkbox" checked={proxy} onChange={e => setProxy(e.target.checked)}/>{uiText("同时生成带时间码的审片小样")}</label><button onClick={() => create("contact-sheet")}>{uiText("生成联系表")}</button>
 <h4>{uiText("GIF 预览")}</h4><div className="pair"><label>{uiText("开始秒数")}<input aria-label={uiText("GIF开始秒数")} type="number" min={0} step={.1} value={start} onChange={e => setStart(Number(e.target.value))}/></label><label>{uiText("片段秒数")}<input aria-label={uiText("GIF片段秒数")} type="number" min={1} max={10} step={.1} value={duration} onChange={e => setDuration(Number(e.target.value))}/></label><label>{uiText("GIF宽度")}<input aria-label={uiText("GIF宽度")} type="number" min={96} max={1280} value={width} onChange={e => setWidth(Number(e.target.value))}/></label></div><button onClick={() => create("gif")}>{uiText("生成 GIF 预览")}</button></fieldset>{busy && <button onClick={() => controller.current?.abort()}>{uiText("取消交付素材生成")}</button>}
 {result && <div className="delivery"><img src={result.image} alt={uiText("生成的交付素材")} style={{ maxWidth: "100%", maxHeight: 480, objectFit: "contain" }}/><DownloadLink download href={SIDECAR_BASE + result.url}>{uiText("下载交付素材")}</DownloadLink>{result.proxyUrl && <DownloadLink download href={SIDECAR_BASE + result.proxyUrl}>{uiText("下载时间码审片小样")}</DownloadLink>}{result.frameTimes && <small>{uiText("实际抽帧：")}{result.frameTimes.map((time: number) => time.toFixed(2) + "秒").join("、")}</small>}</div>}<output role="status">{busy ? uiText("正在生成…") : notice}</output></section>;
}
