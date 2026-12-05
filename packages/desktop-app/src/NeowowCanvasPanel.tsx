import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import {NeowowTextPanel} from "./NeowowTextPanel";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
type Receipt = {
    token: string;
    kind: string;
    status: string;
    taskId?: string;
    shotId?: string;
    scriptId?: string;
    error?: string;
    files: any[];
    preview: any;
};
export function NeowowCanvasPanel({ lane, projectId, shotId, prompt: visualPrompt, narration, accountId, deviceFingerprint, token, initialAspect, presenterReferences = [], prepare, begin, finish, apply }: {
    lane: ScenarioType;
    projectId: string;
    shotId: string;
    prompt: string;
    narration: string;
    accountId: string;
    deviceFingerprint: string;
    token?: string;
    initialAspect: string;
    presenterReferences?: string[];
    prepare: () => Promise<boolean>;
    begin: () => void;
    finish: () => void;
    apply: (file: string, kind: "image" | "video" | "audio") => void;
}) {
    const [canvas, setCanvas] = useState(""), [canvases, setCanvases] = useState<any[]>([]), [models, setModels] = useState<any[]>([]), [kind, setKind] = useState<"image" | "video" | "audio">("image"), [model, setModel] = useState("gpt-image-2.6-flare"), [prompt, setPrompt] = useState(visualPrompt);
    const [size, setSize] = useState("2K"), [quality, setQuality] = useState("medium"), [resolution, setResolution] = useState("720p"), [duration, setDuration] = useState(5), [aspect, setAspect] = useState(initialAspect), [transparent, setTransparent] = useState(false), [format, setFormat] = useState(""), [complexity, setComplexity] = useState("medium"), [engine, setEngine] = useState("seed");
    const [imageCount, setImageCount] = useState(1), [usePresenter, setUsePresenter] = useState(true);
    const [images, setImages] = useState(""), [videos, setVideos] = useState(""), [audios, setAudios] = useState(""), [referenceSeconds, setReferenceSeconds] = useState(5), [quote, setQuote] = useState<any>(), [receipts, setReceipts] = useState<Receipt[]>([]), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const [videoMode,setVideoMode]=useState("universal");
    const [recovery, setRecovery] = useState<Record<string, string>>({});
    const suffix = "?lane=" + lane, headers = { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) };
    async function request(body: any) {
        const r = await fetch(SIDECAR_BASE + "/api/neowow" + suffix, { method: "POST", headers, body: JSON.stringify(body) });
        const data = await r.json();
        if (!r.ok)
            throw new Error(data.error ?? "NeoWoW操作失败");
        return data;
    }
    async function read(type: string) {
        const r = await fetch(SIDECAR_BASE + "/api/neowow" + suffix + "&kind=" + type + (type==="video"?"&videoMode="+videoMode:"") + (type === "receipts" ? "&projectId=" + encodeURIComponent(projectId) : ""), { headers: token ? { Authorization: "Bearer " + token } : undefined });
        const data = await r.json();
        if (!r.ok)
            throw new Error(data.error ?? "读取NeoWoW失败");
        return data;
    }
    async function load() { setReceipts((await read("receipts")).receipts); }
    async function perform(fn: () => Promise<void>) {
        setBusy(true);
        try {
            await fn();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [projectId, lane]);
    useEffect(() => { setQuote(undefined); }, [canvas, kind, model, prompt, size, quality, resolution, duration, aspect, transparent, format, complexity, engine, imageCount, images, videos, audios, referenceSeconds,videoMode, shotId, usePresenter, JSON.stringify(presenterReferences)]);
    useEffect(() => { setPrompt(kind === "audio" ? narration : visualPrompt); }, [shotId]);
    const refs = (value: string) => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    async function preview() {
        await perform(async () => {
            if (!await prepare())
                return;
            const result = await request({ action: "preview", kind,videoMode, model, projectId, shotId: kind === "audio" ? undefined : shotId, sessionId: canvas, prompt, engine, duration, resolution, aspect, size, quality, imageCount: kind === "image" ? imageCount : undefined, transparent: kind === "image" && transparent, outputFormat: kind === "image" ? format || undefined : undefined, complexity: kind === "image" ? complexity : undefined, images: [...new Set([...refs(images), ...(usePresenter && kind !== "audio" ? presenterReferences : [])])], videos: refs(videos), audios: refs(audios), referenceSeconds: videos.trim() ? referenceSeconds : undefined, accountId, deviceFingerprint });
            setQuote({ ...result, prompt });
            await load();
            setNotice("已完成正式CLI试算，尚未提交生成");
        });
    }
    async function submit() {
        if (!quote)
            return;
        begin();
        try {
            await perform(async () => {
                const result = await request({ action: "submit", token: quote.token, confirmed: true });
                setQuote(undefined);
                await load();
                setNotice(result.taskId ? "已保存生成收据：" + result.taskId : "提交结果待查询，请保留原收据");
            });
        }
        finally {
            finish();
        }
    }
    async function status(receipt: Receipt) { await perform(async () => { const result = await request({ action: "status", token: receipt.token }); await load(); setNotice(result.status === "SUCCESS" ? "原任务已完成，结果已保存到本机" : result.error ?? "原任务状态：" + result.status); }); }
    async function adopt(receipt: Receipt, file: any) {
        await perform(async () => {
            if (receipt.kind === "audio") {
                apply(file.file, "audio");
                setNotice("已采用本机配音，保存项目可保留");
                return;
            }
            if (receipt.shotId !== shotId)
                throw new Error("请切换到该任务所属镜头后再采用");
            const response = await fetch(SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/assets" + suffix, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shotId, scriptId: receipt.scriptId, sourceUrl: file.originalFile ?? file.file, type: "ai_generated", providerTaskId: "neowow:" + receipt.token + ":" + file.index, provider: "neowow", model: receipt.preview.model, select: false }) });
            const asset = await response.json();
            if (!response.ok)
                throw new Error(asset.error);
            apply(asset.localFile, receipt.kind as "image" | "video");
            setNotice("已保存为NeoWoW镜头候选，保存项目可保留选择");
        });
    }
    async function upload(file: File) {
        await perform(async () => {
            const ext = file.name.split(".").pop() ?? "";
            const response = await fetch(SIDECAR_BASE + "/api/neowow" + suffix + "&upload=reference&projectId=" + encodeURIComponent(projectId) + "&ext=" + encodeURIComponent(ext), { method: "POST", headers: { "Content-Type": "application/octet-stream", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: file });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            const append = (old: string) => [old, data.url].filter(Boolean).join("\n");
            if (data.mediaType === "image")
                setImages(append);
            else if (data.mediaType === "video")
                setVideos(append);
            else
                setAudios(append);
            setNotice("参考素材已上传并填入对应引用列表");
        });
    }
    const modelId = (m: any) => String(m.model_name ?? m.value ?? m.soundId ?? m.id ?? "");
    return <section className="fields neowow-canvas"><h2>{uiText("NeoWoW 画布工作台")}</h2><p className="hint">{uiText("使用已登录的官方 CLI。先试算，再明确确认本次积分；重开后可继续查询原任务。")}</p>
  <button disabled={busy} onClick={() => perform(async () => { setCanvases(await read("canvas")); setNotice("已读取NeoWoW画布列表"); })}>{uiText("读取NeoWoW画布")}</button>
  {!!canvases.length && <label>{uiText("已有画布")}<select aria-label={uiText("NeoWoW已有画布")} value={canvas} onChange={e => setCanvas(e.target.value)}><option value="">{uiText("选择画布")}</option>{canvases.map(c => <option key={c.sessionId} value={c.sessionId}>{c.name ?? c.title ?? c.sessionId}</option>)}</select></label>}
  <label>{uiText("画布 sessionId")}<input aria-label={uiText("NeoWoW画布sessionId")} value={canvas} onChange={e => setCanvas(e.target.value)}/></label>
  <NeowowTextPanel sessionId={canvas} projectId={projectId} lane={lane} narration={narration} prepare={prepare} begin={begin} finish={finish}/>
  <label>{uiText("画布生成类型")}<select aria-label={uiText("画布生成类型")} value={kind} onChange={e => { const next = e.target.value as typeof kind; setKind(next); setModel(next === "image" ? "gpt-image-2.6-flare" : next === "video" ? "neo-video-2-0" : "seed-audio-1.0"); setPrompt(next === "audio" ? narration : visualPrompt); setModels([]); }}><option value="image">{uiText("图片")}</option><option value="video">{uiText("视频")}</option><option value="audio">{uiText("配音")}</option></select></label>
  <button disabled={busy} onClick={() => perform(async () => { setModels(await read(kind)); setNotice("已读取NeoWoW实时模型或音色"); })}>{uiText("读取画布模型或音色")}</button>
  {!!models.length && <label>{uiText("画布模型目录")}<select aria-label={uiText("NeoWoW画布模型目录")} value={model} onChange={e => setModel(e.target.value)}><option value="">{uiText("选择模型或音色")}</option>{models.map(m => <option key={modelId(m)} value={modelId(m)}>{m.model_display_name ?? m.name ?? m.soundName ?? modelId(m)}</option>)}</select></label>}
  <label>{uiText("画布模型或音色ID")}<input aria-label={uiText("NeoWoW画布模型ID")} value={model} onChange={e => setModel(e.target.value)}/></label>
  <label>{uiText("画布提示词或口播")}<textarea aria-label={uiText("NeoWoW画布提示词")} rows={4} value={prompt} onChange={e => setPrompt(e.target.value)}/></label>
  {kind === "image" && <><div className="pair"><label>{uiText("图片尺寸")}<select aria-label={uiText("NeoWoW图片尺寸")} value={size} onChange={e => setSize(e.target.value)}>{["1K", "2K", "4K"].map(v => <option key={v}>{v}</option>)}</select></label><label>{uiText("图片质量")}<select aria-label={uiText("NeoWoW图片质量")} value={quality} onChange={e => setQuality(e.target.value)}>{["low", "medium", "high"].map(v => <option key={v}>{v}</option>)}</select></label></div><label>{uiText("图片张数")}<input aria-label={uiText("NeoWoW图片张数")} type="number" min={1} step={1} value={imageCount} onChange={e => setImageCount(Number(e.target.value))}/></label><label className="checkbox"><input type="checkbox" checked={transparent} onChange={e => setTransparent(e.target.checked)}/>{uiText("透明背景")}</label><label>{uiText("输出格式")}<select aria-label={uiText("NeoWoW输出格式")} value={format} onChange={e => {
                setFormat(e.target.value);
                if (["svg", "gif"].includes(e.target.value))
                    setSize("1K");
                if (e.target.value === "svg")
                    setImageCount(1);
            }}><option value="">{uiText("静态图片")}</option><option value="gif">{uiText("GIF 动图")}</option><option value="svg">{uiText("SVG 矢量图")}</option></select></label><label>{uiText("构图复杂度")}<select value={complexity} onChange={e => setComplexity(e.target.value)}>{["low", "medium", "high"].map(v => <option key={v}>{v}</option>)}</select></label></>}
  {kind==="video"&&<><label>{uiText("视频生成模式")}<select aria-label={uiText("NeoWoW视频生成模式")} value={videoMode} onChange={event=>{setVideoMode(event.target.value);setModels([]);setModel(event.target.value==="universal"?"neo-video-2-0":"");if(event.target.value==="edit")setUsePresenter(false);}}><option value="universal">{uiText("全能参考")}</option><option value="extend">{uiText("延长已有视频")}</option><option value="edit">{uiText("编辑已有视频")}</option></select></label>{videoMode!=="universal"&&<p className="hint">{uiText(videoMode==="edit"?"填入一段待编辑视频，生成秒数与参考秒数均填写原片实际时长，再读取本模式模型并试算。":"填入参考视频与实际总秒数，再选择延长模型，按新生成时长试算。")}</p>}</>}
  {kind === "video" && <div className="pair"><label>{uiText("视频分辨率")}<select aria-label={uiText("NeoWoW画布视频分辨率")} value={resolution} onChange={e => setResolution(e.target.value)}>{["480p", "720p", "1080p"].map(v => <option key={v}>{v}</option>)}</select></label><label>{uiText("视频秒数")}<input aria-label={uiText("NeoWoW画布视频秒数")} type="number" min={1} max={30} step={1} value={duration} onChange={e => setDuration(Number(e.target.value))}/></label></div>}
  {kind !== "audio" && <label>{uiText("画布输出比例")}<select aria-label={uiText("NeoWoW画布输出比例")} value={aspect} onChange={e => setAspect(e.target.value)}>{["1:1", "3:4", "9:16", "16:9"].map(v => <option key={v}>{v}</option>)}</select></label>}
  {kind === "audio" && <label>{uiText("配音引擎")}<select aria-label={uiText("NeoWoW配音引擎")} value={engine} onChange={e => setEngine(e.target.value)}><option value="seed">{uiText("SeedAudio 场景配音")}</option><option value="minimax">{uiText("MiniMax 音色")}</option></select></label>}
  {!!presenterReferences.length && kind !== "audio" && <label className="checkbox"><input aria-label={uiText("画布使用当前人物参考")} type="checkbox" checked={usePresenter} onChange={e => setUsePresenter(e.target.checked)}/>{uiText("使用当前人物的 ")}{presenterReferences.length}{uiText(" 张参考图")}</label>}
  <details><summary>{uiText("画布参考素材")}</summary><label>{uiText("上传画布参考")}<input aria-label={uiText("上传NeoWoW画布参考")} type="file" accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,.mov,.mp3,.wav,.m4a,.aac,.ogg" disabled={busy} onChange={e => {
            const file = e.target.files?.[0];
            if (file)
                void upload(file);
            e.target.value = "";
        }}/></label><label>{uiText("图片参考地址（每行一个）")}<textarea aria-label={uiText("NeoWoW图片参考")} value={images} onChange={e => setImages(e.target.value)}/></label><label>{uiText("视频参考地址（每行一个）")}<textarea aria-label={uiText("NeoWoW视频参考")} value={videos} onChange={e => setVideos(e.target.value)}/></label><label>{uiText("音频参考地址（每行一个）")}<textarea aria-label={uiText("NeoWoW音频参考")} value={audios} onChange={e => setAudios(e.target.value)}/></label>{videos.trim() && <label>{uiText("参考视频总秒数")}<input aria-label={uiText("NeoWoW参考视频总秒数")} type="number" min={0.1} step={0.1} value={referenceSeconds} onChange={e => setReferenceSeconds(Number(e.target.value))}/></label>}</details>
  <button disabled={busy || !canvas.trim() || !model.trim() || !prompt.trim()} onClick={preview}>{uiText("试算画布任务积分")}</button>
  {quote && <div className="generation-confirm"><strong>{quote.modelName}（{quote.model}）</strong><p>{quote.resolution} · {quote.aspect}{quote.duration ? " · " + quote.duration + uiText("秒") : ""}</p><p>{quote.kind === "image" ? uiText("输出 ") + quote.imageCount + uiText(" 张 · ") : ""}{uiText("参考图片 ")}{quote.images}{uiText(" / 视频 ")}{quote.videos}{uiText(" / 音频 ")}{quote.audios} · {quote.referenceSummary}</p><p>{uiText("本次预估 ")}<b>{quote.points}</b>{uiText(" 积分 · 当前余额 ")}<b>{quote.balance}</b></p><pre>{quote.prompt}</pre>{quote.warnings?.map((v: string) => <p key={v}>{v}</p>)}<button disabled={busy || !quote.sufficientBalance} onClick={submit}>{uiText("确认本次画布生成（")}{quote.points}{uiText("积分）")}</button><button disabled={busy} onClick={() => setQuote(undefined)}>{uiText("取消本次画布确认")}</button></div>}
  <output role="status">{uiText(notice)}</output><h3>{uiText("本工程画布收据")}</h3><button disabled={busy} onClick={() => perform(load)}>{uiText("刷新画布收据")}</button>
  {receipts.map(receipt => <div className="delivery" key={receipt.token}><strong>{receipt.preview.modelName ?? receipt.preview.model} · {receipt.status}</strong><small>{receipt.taskId ?? receipt.token}</small>{receipt.error && <p>{receipt.error}</p>}{receipt.status === "quoted" && <button disabled={busy} onClick={() => setQuote(receipt.preview)}>{uiText("查看已保存预估")}</button>}{!["quoted", "requote"].includes(receipt.status) && <button disabled={busy} onClick={() => status(receipt)}>{uiText("查询画布原任务")}</button>}{!receipt.taskId && ["unknown", "UNKNOWN", "dispatching"].includes(receipt.status) && <div><label>{uiText("找回原平台任务")}<input aria-label={uiText("原平台任务号 ") + receipt.token} placeholder={uiText("填写该画布已经提交的原任务号")} value={recovery[receipt.token] ?? ""} onChange={event => setRecovery(previous => ({ ...previous, [receipt.token]: event.target.value }))}/></label><button disabled={busy || !recovery[receipt.token]?.trim()} onClick={() => perform(async () => { const result = await request({ action: "recover", token: receipt.token, projectId, taskId: recovery[receipt.token].trim() }); await load(); setNotice("已找回原任务 " + result.taskId + "，可继续查询结果"); })}>{uiText("绑定并查询原任务")}</button><small>{uiText("使用该收据的原画布与冻结记录，仅恢复原任务。")}</small></div>}{receipt.files.map(file => <div key={file.index}><small>{uiText("本机结果 ")}{file.index + 1}{file.sourceFormat ? " · " + file.sourceFormat.toUpperCase() : ""}</small><DownloadLink download href={SIDECAR_BASE + (file.originalUrl ?? file.url)}>{uiText("下载")}{file.originalUrl ? uiText("原始文件") : uiText("本机结果")}</DownloadLink><button disabled={busy || receipt.kind !== "audio" && receipt.shotId !== shotId} onClick={() => adopt(receipt, file)}>{uiText("采用画布结果")}</button></div>)}</div>)}
 </section>;
}
