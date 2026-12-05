import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import type { ScenarioType } from "@platform/contracts";
import { useEffect, useState } from "react";
import { readLocalJson } from "./local-client";
import { MediaConnectionsEditor, type MediaConnection } from "./MediaConnectionsEditor";
type Operation = {
    requestId: string;
    connectionId: string;
    model: string;
    name: string;
    appearance: string;
    characterId?: string;
    options: any;
};
export function CharacterSheetMaker({ lane, name, appearance, characterId, apply, onBusy, disabled = false }: {
    lane: ScenarioType;
    name: string;
    appearance: string;
    characterId?: string;
    apply: (url: string) => void;
    onBusy: (busy: boolean) => void;
    disabled?: boolean;
}) {
    const [connections, setConnections] = useState<MediaConnection[]>([]), [connectionId, setConnectionId] = useState(""), [model, setModel] = useState("gpt-image-2.6-flare"), [catalog, setCatalog] = useState<any[]>([]), [input, setInput] = useState("{}"), [operation, setOperation] = useState<Operation>(), [result, setResult] = useState<any>(), [task, setTask] = useState<any>(), [sheets, setSheets] = useState<any[]>([]), [savedTasks, setSavedTasks] = useState<any[]>([]), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    async function request(route: string, body: any) { const r = await fetch(SIDECAR_BASE + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await r.json(); if (!r.ok)
        throw new Error(data.error ?? "人物设定图操作失败"); return data; }
    async function load() {
        const [settings, history, tasks] = await Promise.all([readLocalJson("/api/ai/settings"), readLocalJson("/api/characters/sheets?lane=" + lane), readLocalJson("/api/ai/tasks?all=1&lane=" + lane)]);
        setSavedTasks(tasks.tasks.filter((row: any) => row.purpose === "character-sheet"));
        setConnections(settings.connections);
        setSheets(history.sheets);
        setConnectionId(id => settings.connections.some((item: MediaConnection) => item.id === id) ? id : settings.connections[0]?.id ?? "");
    }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [lane]);
    useEffect(() => { setResult(undefined); }, [name, appearance, characterId]);
    async function perform(fn: () => Promise<void>) { setBusy(true); onBusy(true); try {
        await fn();
    }
    catch (error) {
        setNotice((error as Error).message);
    }
    finally {
        setBusy(false);
        onBusy(false);
    } }
    function receive(data: any) { setTask(data); if (data.status === "completed" && data.url) {
        setResult(data);
        setNotice("设定图已保存，可预览后加入人物参考");
    }
    else
        setNotice(data.error ?? "任务已保存，可查询同一任务，不会自动重新生成"); }
    async function generate() {
        await perform(async () => {
            let options: any;
            try {
                options = { input: JSON.parse(input) };
            }
            catch {
                throw new Error("生图Input需为有效JSON对象");
            }
            const op = { requestId: crypto.randomUUID(), connectionId, model, name, appearance, characterId, options };
            setOperation(op);
            setTask(undefined);
            setResult(undefined);
            receive(await request("/api/characters/sheet?lane=" + lane, op));
            await load();
        });
    }
    async function recover(saved?: any) {
        await perform(async () => {
            if (saved) {
                const connection = connections.find(item => item.id === saved.connectionId && item.provider === saved.provider && item.baseUrl === saved.baseUrl) ?? connections.find(item => item.id === connectionId && item.provider === saved.provider && item.baseUrl === saved.baseUrl);
                if (!connection)
                    throw new Error("原任务平台连接不可用，请先选择相同平台地址的有效连接");
                setConnectionId(connection.id);
                setOperation({ requestId: saved.requestId, connectionId: connection.id, model: saved.model, name, appearance, options: {} });
                setTask(saved);
                receive(await request("/api/characters/sheet?lane=" + lane, { connectionId: connection.id, rowId: saved.id }));
                await load();
                return;
            }
            if (!operation)
                throw new Error("请先选择一条已保存的任务");
            let rowId = task?.rowId;
            if (!rowId) {
                const all = await readLocalJson("/api/ai/tasks?all=1&lane=" + lane);
                rowId = all.tasks.find((item: any) => item.requestId === operation.requestId && item.purpose === "character-sheet")?.id;
            }
            if (!rowId)
                throw new Error("尚未找到这个操作的任务记录，请保留操作标识：" + operation.requestId);
            receive(await request("/api/characters/sheet?lane=" + lane, { connectionId: operation.connectionId, rowId }));
            await load();
        });
    }
    const unresolved = !!operation && (!task || ["submitting", "pending", "processing", "unknown"].includes(task.status));
    const selected = connections.find(item => item.id === connectionId), mediaUrl = (url: string) => url.startsWith("/api/") ? SIDECAR_BASE + url : url;
    return <section className="fields character-sheet-maker"><h3>{uiText("人物四视图设定图")}</h3><p className="hint">{uiText("一次生成正面、侧面、背面和面部特写，预览后再加入人物参考。")}</p>
  <details><summary>{uiText("配置人物生图平台")}</summary><MediaConnectionsEditor saved={connection => { void load().then(() => { if (connection)
        setConnectionId(connection.id); }).catch(error => setNotice(error.message)); }}/></details>
  <fieldset className="fields flush" disabled={busy || disabled}>
   <label>{uiText("人物生图连接")}<select aria-label={uiText("人物生图连接")} value={connectionId} onChange={e => { setConnectionId(e.target.value); setCatalog([]); }}><option value="">{uiText("选择平台连接")}</option>{connections.map(connection => <option key={connection.id} value={connection.id}>{connection.name}</option>)}</select></label>
   <button disabled={!selected} onClick={() => perform(async () => { const data = await request("/api/ai/models", { providers: [{ name: selected!.provider, connectionId }], mediaType: "image" }); setCatalog(data.models); setNotice(data.providers[0]?.message ?? "已读取生图模型目录"); })}>{uiText("读取人物生图目录")}</button>
   {!!catalog.length && <label>{uiText("人物生图目录")}<select aria-label={uiText("人物生图目录")} value={model} onChange={e => setModel(e.target.value)}><option value="">{uiText("选择模型")}</option>{catalog.map(m => <option key={m.id} value={m.id}>{m.name ?? m.id}</option>)}</select></label>}
   <label>{uiText("人物生图模型ID")}<input aria-label={uiText("人物生图模型ID")} value={model} onChange={e => setModel(e.target.value)}/></label>
   <label>{uiText("人物生图Input")}<textarea aria-label={uiText("人物生图Input")} value={input} onChange={e => setInput(e.target.value)} spellCheck={false}/></label>
   <button disabled={unresolved || !selected || !model.trim() || !appearance.trim()} onClick={generate}>{uiText("新生成一次人物设定图")}</button>
   {operation && <><small>{uiText("操作标识：")}{operation.requestId}</small><button onClick={() => recover()}>{uiText("查询本次设定图原任务")}</button></>}
  </fieldset>
  {result && <div className="delivery"><img alt={uiText("新人物四视图设定图")} src={mediaUrl(result.url)} style={{ width: "100%", objectFit: "contain", maxHeight: 360 }}/><details><summary>{uiText("本次设定要求")}</summary><p>{result.prompt}</p></details><button disabled={busy || disabled} onClick={() => { try {
        apply(result.url);
        setNotice("已加入人物参考，保存人物后保留");
    }
    catch (error) {
        setNotice((error as Error).message);
    } }}>{uiText("加入当前人物参考")}</button></div>}
  <div className="character-sheet-tasks"><h4>{uiText("人物设定图任务记录")}</h4><button disabled={busy || disabled} onClick={() => perform(load)}>{uiText("刷新人物设定图任务")}</button>{savedTasks.filter(row => !sheets.some(sheet => sheet.rowId === row.id)).map(row => <div className="delivery" key={row.id}><strong>{row.model} · {row.status}</strong><small>{row.taskId ?? row.requestId}</small>{row.error && <p>{row.error}</p>}<button disabled={busy || disabled} onClick={() => recover(row)}>{uiText("恢复此设定图原任务")}</button></div>)}</div>
  <details><summary>{uiText("已保存的人物设定图")}</summary>{sheets.map(sheet => <div className="delivery" key={sheet.rowId}><img alt={uiText("历史人物设定图")} loading="lazy" src={mediaUrl(sheet.url)} style={{ width: "100%", maxHeight: 200, objectFit: "contain" }}/><details><summary>{uiText("设定要求")}</summary><p>{sheet.prompt}</p></details><button disabled={busy || disabled} onClick={() => setResult(sheet)}>{uiText("预览此设定图")}</button></div>)}</details>
  <output role="status">{uiText(notice)}</output>
 </section>;
}
