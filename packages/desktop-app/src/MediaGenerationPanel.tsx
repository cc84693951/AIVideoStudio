import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { DynamicShotsPanel } from "./DynamicShotsPanel";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
type Connection = {
    id: string;
    name: string;
    provider: string;
    baseUrl: string;
    hasKey: boolean;
};
type Task = {
    id: string;
    rowId: string;
    provider: string;
    baseUrl: string;
    kind: string;
    model: string;
    taskId?: string;
    status: string;
    error?: string;
    resultUrls: string[];
    shotId?: string;
    scriptId?: string;
    createdAt: string;
    savedResponse?: boolean;
    connectionId?: string;
    plan?: any;
    shotCondition?: any;
    files?: any[];
};
const providerLabels: Record<string, string> = { "atlas-cloud": "Atlas Cloud", "fal-ai": "fal.ai", replicate: "Replicate", volcengine: "火山方舟", alibaba: "阿里百炼", siliconflow: "硅基流动", openai: "OpenAI 兼容", pollinations: "Pollinations",ollama:"Ollama 本机生图" };
const states: Record<string, string> = { submitting: "正在提交", pending: "排队中", processing: "生成中", unknown: "待恢复查询", completed: "已完成", failed: "平台已拒绝或失败", cancelled: "已取消" };
async function api(route: string, body?: any, method = body ? "POST" : "GET") {
    const response = await fetch(SIDECAR_BASE + route, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json();
    if (!response.ok)
        throw new Error(data.error ?? "请求失败");
    return data;
}
export function MediaGenerationPanel({ lane, projectId, shotId, currentFile, prompt: initialPrompt, presenterReferences = [], prepare, apply, begin, finish, reload }: {
    lane: ScenarioType;
    projectId: string;
    shotId: string;
    currentFile?: string;
    prompt: string;
    presenterReferences?: string[];
    prepare: () => Promise<boolean>;
    apply: (file: string) => void;
    begin: () => void;
    finish: () => void;
    reload?: () => Promise<void>;
}) {
    const [connections, setConnections] = useState<Connection[]>([]), [connectionId, setConnectionId] = useState(""), [name, setName] = useState(""), [provider, setProvider] = useState("openai"), [baseUrl, setBaseUrl] = useState(""), [apiKey, setApiKey] = useState(""), [editingId, setEditingId] = useState<string>();
    const [model, setModel] = useState(""), [catalog, setCatalog] = useState<any[]>([]), [kind, setKind] = useState<"image" | "video">("image"), [prompt, setPrompt] = useState(initialPrompt), [mode, setMode] = useState("text-to-image"), [first, setFirst] = useState(""), [last, setLast] = useState(""), [input, setInput] = useState("{}");
    const [referenceImages,setReferenceImages]=useState(""),[referenceVideos,setReferenceVideos]=useState(""),[referenceAudios,setReferenceAudios]=useState("");
    const [usePresenter, setUsePresenter] = useState(true), [planned, setPlanned] = useState<any>(), [tasks, setTasks] = useState<Task[]>([]), [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [recoverId, setRecoverId] = useState(""), [recoverRow, setRecoverRow] = useState(""), [pollUrl, setPollUrl] = useState(""), [resultUrl, setResultUrl] = useState("");
    const [chainMode, setChainMode] = useState("pin"), [keyframe, setKeyframe] = useState(""), [condition, setCondition] = useState<any>();
    const connection = connections.find(item => item.id === connectionId);
    const suffix = "?lane=" + lane;
    async function load() { const [settings, data] = await Promise.all([api("/api/ai/settings"), api("/api/ai/tasks?projectId=" + encodeURIComponent(projectId) + "&lane=" + lane)]); setConnections(settings.connections); setTasks(data.tasks); setConnectionId(id => settings.connections.some((item: Connection) => item.id === id) ? id : settings.connections[0]?.id ?? ""); }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [projectId, lane]);
    useEffect(() => { setPlanned(undefined); }, [connectionId, model, kind, mode, prompt, first, last, input, shotId, usePresenter, condition?.id,referenceImages,referenceVideos,referenceAudios,JSON.stringify(presenterReferences)]);
    useEffect(() => { setPrompt(initialPrompt); setFirst(""); setLast(""); setKeyframe(""); setCondition(undefined);setReferenceImages("");setReferenceVideos("");setReferenceAudios(""); }, [shotId]);
    async function perform(operation: () => Promise<void>) {
        setBusy(true);
        try {
            await operation();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const credentials = (task?: Task) => {
        const match = task ? (connections.find(item => item.id === task.connectionId && item.provider === task.provider && item.baseUrl === task.baseUrl) ?? (connection?.provider === task.provider && connection.baseUrl === task.baseUrl ? connection : connections.find(item => item.provider === task.provider && item.baseUrl === task.baseUrl))) : connection;
        if (!match)
            throw new Error("请选择或保存与任务相同平台、相同地址的配置");
        return { connectionId: match.id };
    };
    async function saveConnection() {
        await perform(async () => { const saved = await api("/api/ai/settings", { id: editingId, name: name || provider, provider, baseUrl: baseUrl || undefined, apiKey }); setApiKey(""); setEditingId(saved.id); await load(); setConnectionId(saved.id); setNotice("平台配置已用当前系统账户加密保存"); setPlanned(undefined); });
    }
    async function inspect() {
        await perform(async () => {
            if (!await prepare())
                return;
            let rawInput: any;
            try {
                rawInput = JSON.parse(input);
            }
            catch {
                throw new Error("平台Input需为有效JSON对象");
            }
            const lines=(value:string)=>value.split(/\r?\n/).map(item=>item.trim()).filter(Boolean),actorRefs=[...new Set([...(usePresenter?presenterReferences:[]),...lines(referenceImages)])],videoRefs=lines(referenceVideos),audioRefs=lines(referenceAudios);
            if (first && actorRefs.length)
                throw new Error("人物参考与首尾帧采用不同输入模式，请取消人物参考或清空首尾帧后核对");
            const request = { ...credentials(), model, prompt, mode: videoRefs.length?"video-to-video":actorRefs.length ? (kind === "image" ? "image-to-image" : "image-to-video") : audioRefs.length&&!first?"audio-to-video":mode, kind, imageUrl: first || actorRefs.length === 1 && !videoRefs.length && !audioRefs.length && actorRefs[0] || undefined, referenceImageUrls: actorRefs.length > 1 || actorRefs.length>0&&(videoRefs.length>0||audioRefs.length>0) ? actorRefs : undefined, lastImageUrl: last || undefined,referenceVideoUrls:videoRefs.length?videoRefs:undefined,referenceAudioUrls:audioRefs.length?audioRefs:undefined, options: { input: rawInput }, projectId, shotId, conditionId: condition?.id };
            const plan = await api("/api/ai/plan" + suffix, request);
            setPlanned({ request, plan, requestId: crypto.randomUUID() });
            setNotice("参数已核对；尚未提交生成任务");
        });
    }
    async function generate() {
        if (!planned)
            return;
        const requestId = planned.requestId;
        begin();
        try {
            await perform(async () => {
                if (!await prepare())
                    return;
                const task = await api("/api/ai/" + kind + suffix, { ...planned.request, requestId, expectedPlanDigest: planned.plan.planDigest });
                await load();
                setPlanned(undefined);
                setNotice(task.status === "completed" ? "生成已完成，可以保存为镜头候选" : task.status === "unknown" ? "提交结果待查询，请保留此记录并恢复原任务" : "任务已保存，可查询同一个平台任务号");
            });
        }
        finally {
            finish();
        }
    }
    async function poll(task: Task) { await perform(async () => { const result = await api("/api/ai/status", { ...credentials(task), rowId: task.id, taskId: task.taskId }); await load(); setNotice(result.status === "unknown" ? result.error : "任务状态：" + (states[result.status] ?? result.status)); }); }
    async function adopt(task: Task, index: number) {
        await perform(async () => {
            if (task.shotId !== shotId)
                throw new Error("请先切换到该任务所属的镜头");
            const asset = await api("/api/project/" + encodeURIComponent(projectId) + "/assets" + suffix, { shotId, scriptId: task.scriptId, sourceUrl: task.files?.[index]?.originalFile ?? task.resultUrls[index], providerTaskId: task.id + ":" + index, provider: task.provider, model: task.model, generationPlan: { ...task.plan, condition: task.shotCondition }, type: "ai_generated", select: false });
            apply(asset.localFile);
            await load();
            setNotice("已保存为镜头候选；保存项目可保留此次选择");
        });
    }
    return <section className="fields media-generation"><h2>{uiText("AI 镜头生成与任务恢复")}</h2>
  <p className="hint">{uiText("选择平台、核对输入，再确认生成。平台任务号会保存在本机；查询原任务不会重新提交生成。")}</p>
  <label>{uiText("媒体平台配置")}<select aria-label={uiText("媒体平台配置")} value={connectionId} onChange={e => { setConnectionId(e.target.value); setCatalog([]); }}><option value="">{uiText("选择已保存平台")}</option>{connections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
  <details><summary>{uiText("管理媒体平台密钥")}</summary>
   <label>{uiText("已有配置")}<select aria-label={uiText("编辑媒体平台配置")} value={editingId ?? ""} onChange={e => { const item = connections.find(c => c.id === e.target.value); setEditingId(item?.id); setName(item?.name ?? ""); setProvider(item?.provider ?? "openai"); setBaseUrl(item?.baseUrl ?? ""); setApiKey(""); }}><option value="">{uiText("新增配置")}</option>{connections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>{uiText("配置名称")}<input aria-label={uiText("媒体平台配置名称")} value={name} onChange={e => setName(e.target.value)}/></label>
   <label>{uiText("平台")}<select aria-label={uiText("媒体平台类型")} value={provider} onChange={e => setProvider(e.target.value)}>{Object.entries(providerLabels).map(([id, label]) => <option key={id} value={id}>{uiText(label)}</option>)}</select></label>
   <label>{uiText("服务地址")}<input aria-label={uiText("媒体平台服务地址")} value={baseUrl} placeholder={uiText("留空使用平台官方地址")} onChange={e => setBaseUrl(e.target.value)}/></label>
   <label>API Key<input aria-label={uiText("媒体平台API Key")} type="password" autoComplete="new-password" value={apiKey} placeholder={editingId ? uiText("留空保留原密钥（同一平台与地址）") : uiText("填写平台密钥")} onChange={e => setApiKey(e.target.value)}/></label>
   <div className="row"><button disabled={busy} onClick={saveConnection}>{uiText("加密保存平台配置")}</button><button disabled={busy || !editingId} onClick={() => perform(async () => { await api("/api/ai/settings", { id: editingId }, "DELETE"); setEditingId(undefined); await load(); setNotice("已移除平台配置；历史任务仍保留"); })}>{uiText("移除配置")}</button></div>
  </details>
  <div className="row"><button disabled={busy || !connection} onClick={() => perform(async () => { const result = await api("/api/ai/models", { providers: [{ name: connection!.provider, connectionId }], mediaType: kind }); setCatalog(result.models); setNotice(result.providers[0]?.message ?? (result.models.length ? "已读取实时模型目录" : "此平台请填写完整模型ID")); })}>{uiText("读取实时模型目录")}</button><button disabled={busy || !connection} onClick={() => perform(async () => { const result = await api("/api/ai/test-provider", credentials()); setNotice(result.message); })}>{uiText("测试平台连接")}</button></div>
  {!!catalog.length && <label>{uiText("目录模型")}<select aria-label={uiText("媒体目录模型")} value={model} onChange={e => setModel(e.target.value)}><option value="">{uiText("选择模型")}</option>{catalog.map((m: any) => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}</select></label>}
  <label>{uiText("完整模型ID")}<input aria-label={uiText("媒体生成模型ID")} value={model} onChange={e => setModel(e.target.value)}/></label>
  <label>{uiText("生成类型")}<select aria-label={uiText("媒体生成类型")} value={kind} onChange={e => { const k = e.target.value as "image" | "video"; setKind(k); setMode(k === "image" ? "text-to-image" : "text-to-video"); setCatalog([]); }}><option value="image">{uiText("图片")}</option><option value="video">{uiText("视频")}</option></select></label>
  <label>{uiText("输入方式")}<select aria-label={uiText("媒体输入方式")} value={mode} onChange={e => setMode(e.target.value)}>{(kind === "image" ? ["text-to-image", "image-to-image"] : ["text-to-video", "image-to-video", "video-to-video", "audio-to-video"]).map(value => <option key={value} value={value}>{uiText(({ "text-to-image": "文生图", "image-to-image": "图生图", "text-to-video": "文生视频", "image-to-video": "图生视频", "video-to-video": "视频参考", "audio-to-video": "音频参考" } as any)[value])}</option>)}</select></label>
  {kind === "video" && <details className="shot-chain" open><summary>{uiText("链式首尾帧与逐镜重跑")}</summary><label>{uiText("接缝模式")}<select aria-label={uiText("动态接缝模式")} value={chainMode} onChange={event => { setChainMode(event.target.value); setCondition(undefined); setPlanned(undefined); }}><option value="pin">{uiText("钉帧：上镜尾帧到本镜关键帧")}</option><option value="continue">{uiText("续拍：从上镜尾帧继续")}</option><option value="reference">{uiText("AI参考过渡：前镜尾帧与本镜关键帧")}</option><option value="off">{uiText("关闭：独立使用本镜关键帧")}</option></select></label><label>{uiText("本镜原始关键帧")}<input aria-label={uiText("动态原始关键帧")} value={keyframe} onChange={event => { setKeyframe(event.target.value); setCondition(undefined); setPlanned(undefined); }} placeholder={uiText("留空自动使用当前关键帧或候选中保留的原图")}/></label><button disabled={busy} onClick={() => perform(async () => {
                if (!await prepare())
                    return;
                const result = await api("/api/project/" + encodeURIComponent(projectId) + "/shot-condition" + suffix, { shotId, mode: chainMode, keyframe: keyframe || undefined });
                setCondition(result);
                setFirst(result.referenceImages?"":result.firstFrame);
                setReferenceImages(result.referenceImages?.join("\n")??"");
                setLast(result.lastFrame ?? "");
                setMode("image-to-video");
                setUsePresenter(false);
                setPrompt(result.prompt);
                setNotice("已编译真实接缝与原始关键帧，核对参数后确认本镜生成");
            })}>{uiText("编译接缝 / 保留原图重跑动态")}</button>{condition && <p role="note">{uiText("已保存 ")}{condition.anchorCount}{uiText(" 个首尾帧锚点 · 后期TTS配音")}{condition.previousShotId ? uiText(" · 前镜 ") + condition.previousShotId : uiText(" · 首镜独立起拍")}</p>}</details>}
  <label>{uiText("生成提示词")}<textarea aria-label={uiText("媒体生成提示词")} rows={4} value={prompt} onChange={e => setPrompt(e.target.value)}/></label>
  {!mode.startsWith("text-") && <><label>{uiText("首帧或参考图片")}<input aria-label={uiText("生成首帧")} value={first} onChange={e => {setFirst(e.target.value);setCondition(undefined);}} placeholder={uiText("已登记本机图片或HTTPS图片地址")}/></label><button disabled={busy || !currentFile} onClick={() => setFirst(currentFile ?? "")}>{uiText("使用当前镜头图片作参考")}</button>{kind === "video" && <label>{uiText("尾帧（可选）")}<input aria-label={uiText("生成尾帧")} value={last} onChange={e => {setLast(e.target.value);setCondition(undefined);}}/></label>}</>}
  {!!presenterReferences.length && <label className="checkbox"><input aria-label={uiText("镜头使用当前人物参考")} type="checkbox" checked={usePresenter} onChange={e => setUsePresenter(e.target.checked)}/>{uiText("使用当前人物的 ")}{presenterReferences.length}{uiText(" 张参考图（按模型支持的参考模式核对）")}</label>}
  <details className="model-reference-lists"><summary>{uiText("多参考素材")}</summary><label>{uiText("参考图片（每行一个）")}<textarea aria-label={uiText("媒体多参考图片")} value={referenceImages} onChange={event=>{setReferenceImages(event.target.value);setCondition(undefined);}}/></label>{kind==="video"&&<><label>{uiText("参考视频（每行一个HTTPS地址）")}<textarea aria-label={uiText("媒体参考视频")} value={referenceVideos} onChange={event=>{setReferenceVideos(event.target.value);setCondition(undefined);}}/></label><label>{uiText("参考音频（每行一个HTTPS地址）")}<textarea aria-label={uiText("媒体参考音频")} value={referenceAudios} onChange={event=>{setReferenceAudios(event.target.value);setCondition(undefined);}}/></label></>}<small>{uiText("首尾帧与多参考素材按模型支持方式分别使用，核对后的提交参数会完整显示。")}</small></details>
  <label>{uiText("平台 Input 参数")}<textarea aria-label={uiText("媒体平台Input参数")} rows={4} value={input} onChange={e => setInput(e.target.value)} spellCheck={false}/></label>
  <small>{uiText("按模型文档填写 JSON 参数，例如时长、分辨率或宽高。Atlas、fal 和 Replicate 会读取模型公开定义校验。NeoWoW 请使用已有的积分试算与确认入口。")}</small>
  <button disabled={busy || !connection || !model.trim() || !prompt.trim()} onClick={inspect}>{uiText("核对生成参数")}</button>
  {planned && <div className="generation-confirm"><strong>{uiText("本次提交：")}{planned.plan.provider} / {planned.plan.model}</strong><pre>{JSON.stringify(planned.plan.input, (_key, value) => typeof value === "string" && value.startsWith("data:") ? "已载入参考图片（" + Math.round(value.length * 3 / 4 / 1024) + " KB）" : value, 2)}</pre>{planned.plan.warnings?.map((warning: string, index: number) => <p role="note" key={index}>{warning}</p>)}<p>{uiText("确认后会调用所选平台生成，费用由该平台按账户规则收取。")}</p><button disabled={busy} onClick={generate}>{uiText("确认生成")}{kind === "image" ? uiText("图片") : uiText("视频")}</button><button disabled={busy} onClick={() => setPlanned(undefined)}>{uiText("取消本次生成")}</button></div>}
  <output role="status">{uiText(notice)}</output>
  {kind === "video" && <DynamicShotsPanel lane={lane} projectId={projectId} connectionId={connectionId} model={model} options={input} mode={chainMode} prepare={prepare} reload={reload}/>}

  <div className="row"><h3>{uiText("已保存任务")}</h3><button disabled={busy} onClick={() => perform(load)}>{uiText("刷新任务记录")}</button></div>
  {tasks.map(task => <div className="delivery" key={task.id}><strong>{task.model} · {uiText(states[task.status] ?? task.status)}</strong>{task.shotCondition && <small>{uiText("接缝 ")}{uiText(({ pin: "钉帧", continue: "续拍", reference:"AI参考过渡", off: "关闭" } as any)[task.shotCondition.mode])} · {task.shotCondition.anchorCount}{uiText(" 帧锚点 · 后期配音")}</small>}<small>{task.taskId ?? (task.status === "completed" ? "本机已保存结果" : task.savedResponse ? "已保存原平台回执" : "尚未取得平台任务号")} · {new Date(task.createdAt).toLocaleString()}</small>{task.error && <p>{task.error}</p>}
   {["pending", "processing", "unknown"].includes(task.status) && <button disabled={busy || !task.taskId && !task.savedResponse} onClick={() => poll(task)}>{!task.taskId && task.savedResponse ? uiText("恢复已保存结果") : uiText("查询原任务")}</button>}
   {task.status === "unknown" && !task.taskId && !task.savedResponse && <button disabled={busy} onClick={() => { setRecoverRow(task.id); setNotice("请在平台查到原任务号后填写恢复信息"); }}>{uiText("绑定原平台任务号")}</button>}
   {task.resultUrls.map((url, index) => <div key={index}><small>{uiText("结果 ")}{index + 1}</small>{task.files?.[index]?.originalUrl && <DownloadLink download href={SIDECAR_BASE + task.files[index].originalUrl}>{uiText("下载原始")}{task.files[index].sourceFormat?.toUpperCase()}{uiText("文件")}</DownloadLink>}<button disabled={busy || task.shotId !== shotId} onClick={() => adopt(task, index)}>{uiText("保存为当前镜头候选")}</button></div>)}
  </div>)}
  <details><summary>{uiText("恢复已有平台任务")}</summary><p className="hint">{uiText("填写已经提交的任务号，仅登记和查询该任务。")}</p>
   <label>{uiText("待恢复记录ID")}<input aria-label={uiText("恢复任务记录ID")} value={recoverRow} onChange={e => setRecoverRow(e.target.value)} placeholder={uiText("恢复提交结果未知的记录时填写")}/></label>
   <label>{uiText("平台任务号")}<input aria-label={uiText("恢复平台任务号")} value={recoverId} onChange={e => setRecoverId(e.target.value)}/></label>
   {connection?.provider === "fal-ai" && <><label>{uiText("fal 状态地址")}<input aria-label={uiText("fal状态地址")} value={pollUrl} onChange={e => setPollUrl(e.target.value)}/></label><label>{uiText("fal 结果地址")}<input aria-label={uiText("fal结果地址")} value={resultUrl} onChange={e => setResultUrl(e.target.value)}/></label></>}
   <button disabled={busy || !connection || !recoverId.trim()} onClick={() => perform(async () => {
            if (!await prepare())
                return;
            await api("/api/ai/recover" + suffix, { ...credentials(), rowId: recoverRow || undefined, taskId: recoverId, projectId, shotId, kind, model, pollUrl: pollUrl || undefined, resultUrl: resultUrl || undefined });
            await load();
            setNotice("原平台任务已登记，可查询同一任务");
        })}>{uiText("恢复原任务记录")}</button>
  </details>
 </section>;
}
