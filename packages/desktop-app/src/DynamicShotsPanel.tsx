import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
const names: Record<string, string> = { prepared: "待确认", running: "制作中", attention: "待处理原任务", cancelled: "已停止剩余镜头", done: "已完成", waiting: "待制作", submitting: "正在提交", pending: "原任务处理中", saved: "结果已保存为候选" };
export function DynamicShotsPanel({ lane, projectId, connectionId, model, options, mode, prepare, reload }: {
    lane: ScenarioType;
    projectId: string;
    connectionId: string;
    model: string;
    options: string;
    mode: string;
    prepare: () => Promise<boolean>;
    reload?: () => Promise<void>;
}) {
    const [batches, setBatches] = useState<any[]>([]), [working, setWorking] = useState(false), [notice, setNotice] = useState("");
    const route = "/api/project/" + encodeURIComponent(projectId) + "/dynamic-batches", suffix = "?lane=" + lane;
    async function api(action: string, body?: any) {
        const response = await fetch(SIDECAR_BASE + route + action + suffix, { method: body ? "POST" : "GET", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error ?? "逐镜制作失败");
        return result;
    }
    async function load() { const result = await api(""); setBatches(result.batches); }
    useEffect(() => {
        let alive = true, timer: number | undefined;
        const check = async () => {
            try {
                const result = await api("");
                if (alive)
                    setBatches(result.batches);
            }
            catch (error) {
                if (alive)
                    setNotice((error as Error).message);
            }
            if (alive)
                timer = window.setTimeout(check, 1800);
        };
        void check();
        return () => { alive = false; clearTimeout(timer); };
    }, [projectId, lane]);
    async function perform(action: () => Promise<void>) {
        setWorking(true);
        setNotice("");
        try {
            await action();
            await load();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setWorking(false);
        }
    }
    return <section className="dynamic-shots-panel" aria-label={uiText("整片逐镜动态制作")}><h3>{uiText("整片逐镜动态制作")}</h3><p>{uiText("将已有关键帧依次制作成动态镜头。已完成的动态默认跳过，原图与每镜候选会保留。")}</p><p>{uiText("本次使用上方所选平台、模型与参数，接缝：")}{uiText(({ pin: "钉帧", continue: "续拍", reference:"AI参考过渡", off: "关闭" } as any)[mode])}{uiText("。先核对镜头数量，再确认本批次生成。")}</p><button disabled={working || !connectionId || !model.trim()} onClick={() => perform(async () => {
            if (!await prepare())
                return;
            let input: any;
            try {
                input = JSON.parse(options);
            }
            catch {
                throw new Error("平台Input需为有效JSON");
            }
            await api("", { connectionId, model, mode, options: { input } });
            setNotice("逐镜计划已保存，尚未提交生成");
        })}>{uiText("核对整片动态计划")}</button>
 <output role="status">{uiText(notice)}</output>{batches.map(batch => <article className="dynamic-batch" key={batch.id} aria-label={uiText("逐镜批次 ") + batch.id}><header><strong>{uiText(names[batch.status] ?? batch.status)} · {batch.completed}/{batch.total}</strong><small>{batch.provider} / {batch.model}</small></header>{batch.error && <p role="note">{batch.error}</p>}<ol>{batch.steps.map((step: any, index: number) => <li key={step.shotId}><img alt={uiText("批次关键帧 ") + (index + 1)} src={SIDECAR_BASE + "/api/files/" + encodeURIComponent(step.keyframe)}/><div><small>{String(index + 1).padStart(2, "0")} · {uiText(names[step.status] ?? step.status)}</small><p>{step.narration}</p>{step.taskId && <small>{uiText("原任务 ")}{step.taskId}</small>}{step.file && <DownloadLink download href={SIDECAR_BASE + "/api/files/" + encodeURIComponent(step.file)}>{uiText("下载本镜动态")}</DownloadLink>}</div></li>)}</ol><details><summary>{uiText("本批次实际模型与输入参数")}</summary><pre>{JSON.stringify(batch.steps.map((step: any) => ({ shotId: step.shotId, model: step.model, input: step.preview.input })), null, 2)}</pre></details><div className="row">{batch.status === "prepared" && <><p>{uiText("确认后依次提交 ")}{batch.total}{uiText(" 个视频任务，由 ")}{batch.provider}{uiText(" 按账户规则计费。")}</p><button disabled={working} onClick={() => perform(async () => { await api("/" + batch.id + "/confirm", { confirmed: true, count: batch.total, specDigest: batch.specDigest }); setNotice("本批次已确认，正在逐镜制作"); })}>{uiText("确认生成本批 ")}{batch.total}{uiText(" 个镜头")}</button></>}{batch.status === "attention" && <button disabled={working} onClick={() => perform(async () => { await api("/" + batch.id + "/resume", {}); setNotice("已查询原任务并继续本批次"); })}>{uiText("查询原任务并继续本批次")}</button>}{!["done", "cancelled"].includes(batch.status) && <button disabled={working} onClick={() => perform(async () => { await api("/" + batch.id + "/cancel", {}); setNotice("已停止剩余镜头，已提交的原任务仍保留"); })}>{uiText("停止剩余镜头")}</button>}{batch.completed > 0 && reload && <button disabled={working || batch.status === "running"} onClick={() => perform(async () => { await reload(); setNotice("已载入动态镜头"); })}>{uiText("在编辑器载入动态结果")}</button>}</div></article>)}
 </section>;
}
