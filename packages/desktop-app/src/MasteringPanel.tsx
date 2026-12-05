import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
export function MasteringPanel({ source }: {
    source: string;
}) {
    const [normalize, setNormalize] = useState(true), [deflicker, setDeflicker] = useState(false), [label, setLabel] = useState("投放母版"), [busy, setBusy] = useState(false), [report, setReport] = useState<any>(), [file, setFile] = useState<any>(), [notice, setNotice] = useState("");
    const controller = useRef<AbortController | undefined>(undefined);
    useEffect(() => { controller.current?.abort(); setReport(undefined); setFile(undefined); setNotice(""); }, [source]);
    useEffect(() => () => controller.current?.abort(), []);
    async function perform(apply: boolean) {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/delivery/mastering", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, apply, normalizeAudio: normalize, deflicker, label }), signal: owned.signal });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error ?? "母版操作失败");
            setReport(result);
            if (result.applied)
                setFile(result);
            setNotice(result.applied ? "已另存母版，原成片保留" : "分析完成，未生成处理副本");
        }
        catch (error) {
            setNotice(owned.signal.aborted ? "已取消母版操作" : (error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const analysis = report?.analysis;
    return <details className="delivery mastering-panel"><summary>{uiText("连续性与母版处理")}</summary><div className="fields flush"><p className="hint">{uiText("先检查实际切点、亮度变化和响度。选择处理项后，应用会另存母版。")}</p><button disabled={busy} onClick={() => perform(false)}>{uiText("只分析母版")}</button>{analysis && <div className="delivery"><strong>{uiText("成片 ")}{analysis.duration.toFixed(2)}{uiText(" 秒 · 检出切点 ")}{analysis.continuity.cutTimes.length}{uiText(" 处")}</strong><small>{uiText("相邻帧平均亮度变化 ")}{analysis.continuity.meanAdjacentLumaDelta.toFixed(2)}</small><small>{analysis.loudness ? uiText("综合响度 ") + analysis.loudness.input_i + uiText(" LUFS · 真峰值 ") + analysis.loudness.input_tp + " dBTP" : uiText("源片没有音轨")}</small><details><summary>{uiText("查看实际切点")}</summary><p>{analysis.continuity.cutTimes.map((value: number) => value.toFixed(2) + " 秒").join("、") || "未检出明显切点"}</p></details><p className="hint">{analysis.continuity.note}</p></div>}
 <fieldset disabled={busy} className="fields flush"><label>{uiText("母版名称")}<input aria-label={uiText("母版名称")} value={label} onChange={e => setLabel(e.target.value)}/></label><label className="checkbox"><input aria-label={uiText("母版响度归一")} type="checkbox" checked={normalize} onChange={e => setNormalize(e.target.checked)}/>{uiText("两遍响度归一")}</label><label className="checkbox"><input aria-label={uiText("母版去闪烁")} type="checkbox" checked={deflicker} onChange={e => setDeflicker(e.target.checked)}/>{uiText("去闪烁（确认画面存在闪烁时选择）")}</label><button disabled={!normalize && !deflicker} onClick={() => perform(true)}>{uiText("应用并另存母版")}</button></fieldset>{busy && <button onClick={() => controller.current?.abort()}>{uiText("取消母版操作")}</button>}{report?.warnings?.map((warning: string) => <p key={warning}>{warning}</p>)}{file && <div className="delivery"><video controls preload="metadata" src={SIDECAR_BASE + file.url}/><DownloadLink download href={SIDECAR_BASE + file.url}>{uiText("下载新母版")}</DownloadLink><small>{uiText("处理后相邻帧平均亮度变化 ")}{file.after.continuity.meanAdjacentLumaDelta.toFixed(2)}</small></div>}<output role="status">{uiText(notice)}</output></div></details>;
}
