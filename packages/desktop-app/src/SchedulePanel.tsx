import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { projectStorage, type Lane, type SavedProject } from "./workspace";
type Schedule = {
    id: string;
    lane: Lane;
    name: string;
    time: string;
    timezone: string;
    enabled: boolean;
    regenerate: boolean;
    stock: boolean;
    projectKey: string;
};
type Run = {
    id: string;
    scheduleId: string;
    lane: Lane;
    slot: string;
    status: string;
    stage: string;
    error?: string;
    result?: {
        batchId: string;
    };
};
export function SchedulePanel({ lane, snapshot, token, openBatch, }: {
    lane: Lane;
    snapshot: () => SavedProject;
    token?: string;
    openBatch: () => void;
}) {
    const project=snapshot(),projectKey=lane+"/"+encodeURIComponent(project.sku?.skuId??project.topic?.projectId??"");
    const [items, setItems] = useState<Schedule[]>([]), [runs, setRuns] = useState<Run[]>([]), [id, setId] = useState<string>();
    const [name, setName] = useState(""), [time, setTime] = useState("09:00"), [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const [enabled, setEnabled] = useState(false), [regenerate, setRegenerate] = useState(true), [stock, setStock] = useState(true), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    async function request(method = "GET", body?: unknown) {
        const response = await fetch(SIDECAR_BASE + "/v1/schedules", {
            method,
            headers: { "Content-Type": "application/json" },
            body: body ? JSON.stringify(body) : undefined,
        });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error);
        const selected=result.schedules.filter((x:Schedule)=>x.lane===lane&&x.projectKey===projectKey);setItems(selected);
        setRuns(result.runs.filter((x:Run)=>x.lane===lane&&selected.some((schedule:Schedule)=>schedule.id===x.scheduleId)));
        return result;
    }
    useEffect(() => {
        const poll = () => request().catch((e) => setNotice(e.message));
        void poll();
        const timer = setInterval(poll, 4000);
        return () => clearInterval(timer);
    }, [lane,projectKey]);
    async function save() {
        setBusy(true);
        try {
            const project = snapshot(), identity = project.sku?.skuId ?? project.topic?.projectId;
            if (!identity)
                throw new Error("请先填写项目资料");
            await projectStorage(lane, project);
            await request("POST", {
                id,
                lane,
                name: name.trim() || project.sku?.productName || project.topic?.topicTitle,
                time,
                timezone,
                enabled,
                regenerate,
                stock,
                projectKey: lane + "/" + encodeURIComponent(identity),
                gatewayToken: token,
            });
            setNotice("已保存定时任务，使用此项目的最新保存版本。");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function action(id: string, action: "run" | "retry" | "cancel") {
        setBusy(true);
        try {
            await request("PATCH", { id, action });
            setNotice(action === "run" ? "任务已开始，可在下方查看进度" : "任务状态已更新");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const statuses: Record<string, string> = {
        pending: "等待开始",
        running: "正在制作",
        queued: "已加入合成队列",
        done: "已完成",
        failed: "失败",
        interrupted: "中断",
        cancelled: "已取消",
    };
    return (<section className="fields">
      <h2>{uiText("定时日更")}</h2>
      <p className="hint">{uiText("每天按指定时区制作当前保存项目。保持软件运行；重开后会补做当日已过时间的任务。已完成步骤会保存，失败后可继续。")}</p>
      <label>{uiText("任务名称")}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={uiText("使用当前项目名称")}/>
      </label>
      <div className="pair">
        <label>{uiText("每天时间")}<input type="time" value={time} onChange={(e) => setTime(e.target.value)}/>
        </label>
        <label>{uiText("时区")}<input value={timezone} onChange={(e) => setTimezone(e.target.value)}/>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={regenerate} onChange={(e) => setRegenerate(e.target.checked)}/>{uiText("每次按当前事实重写脚本")}</label>
      <label className="check">
        <input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)}/>{uiText("自动匹配本地与免费素材")}</label>
      <label className="check">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)}/>{uiText("启用每日制作")}</label>
      <div className="pair">
        <button disabled={busy} onClick={save}>
          {id ? uiText("保存任务修改") : uiText("保存定时任务")}
        </button>
        {id && (<button onClick={() => {
                setId(undefined);
                setName("");
                setEnabled(false);
            }}>{uiText("新建另一个任务")}</button>)}
      </div>
      <small role="status">{uiText(notice)}</small>
      {items.map((item) => (<div className="delivery" key={item.id}>
          <b>{item.name}</b>
          <small>
            {item.time} · {item.timezone} · {item.enabled ? uiText("已启用") : uiText("已停用")}
          </small>
          <div className="pair">
            <button disabled={busy} onClick={() => {
                setId(item.id);
                setName(item.name);
                setTime(item.time);
                setTimezone(item.timezone);
                setEnabled(item.enabled);
                setRegenerate(item.regenerate);
                setStock(item.stock);
            }}>{uiText("编辑")}</button>
            <button disabled={busy} onClick={() => action(item.id, "run")}>{uiText("立即制作")}</button>
          </div>
          <button disabled={busy} onClick={async () => {
                try {
                    await request("DELETE", { id: item.id });
                    if (id === item.id)
                        setId(undefined);
                }
                catch (e) {
                    setNotice((e as Error).message);
                }
            }}>{uiText("移除定时任务")}</button>
        </div>))}
      <h3>{uiText("执行记录")}</h3>
      {runs.map((run) => (<div className="delivery" key={run.id}>
          <b>{uiText(statuses[run.status] ?? run.status)}</b>
          <small>
            {run.slot.startsWith("manual-") ? uiText("手动制作") : run.slot} ·{" "}
            {uiText(run.status==="done"?"已完成":({
                prepare: "读取项目",
                script: "写脚本",
                assets: "配素材",
                queue: "提交合成",
                queued: "合成队列",
            }[run.stage as "script"] ?? run.stage))}
          </small>
          {run.error && <small>{uiText(run.error)}</small>}
          {["failed", "interrupted"].includes(run.status) && (<button disabled={busy} onClick={() => action(run.id, "retry")}>{uiText("从已完成步骤继续")}</button>)}
          {run.status === "pending" && (<button onClick={() => action(run.id, "cancel")}>{uiText("取消")}</button>)}
          {run.result && <button onClick={openBatch}>{uiText("查看批量结果")}</button>}
        </div>))}
    </section>);
}
