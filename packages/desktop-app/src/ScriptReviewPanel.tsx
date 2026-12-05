import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect,useState } from "react";
import type { TimelineSpec, ShotSpec, ScenarioType } from "@platform/contracts";
export function ScriptReviewPanel({ lane, projectId, timeline, prepare, apply }: {
    lane: ScenarioType;
    projectId: string;
    timeline: TimelineSpec;
    prepare: () => Promise<boolean>;
    apply: (patches: {
        shotId: string;
        narration?: string;
        description?: string;
    }[]) => void;
}) {
    const [report, setReport] = useState<any>(), [selected, setSelected] = useState<string[]>([]), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const [automatic,setAutomatic]=useState<any>();
    useEffect(()=>{let alive=true;void fetch(SIDECAR_BASE + "/api/project/"+encodeURIComponent(projectId)+"/script-judge?lane="+lane).then(response=>response.json()).then(result=>{if(alive){setAutomatic(result.latest);if(result.latest?.report)setReport(result.latest.report);}}).catch(()=>{});return()=>{alive=false;};},[projectId,lane]);
    async function review() {
        setBusy(true);
        try {
            if (!await prepare())
                throw new Error("项目保存失败，请先处理保存提示");
            const response = await fetch(SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/script-judge?lane=" + lane, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scriptId: "current" }) });
            const value = await response.json();
            if (!response.ok)
                throw new Error(value.error);
            setReport(value);
            setSelected([]);
            setNotice("评审完成，请选择需要采用的建议");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const choose = (key: string, on: boolean) => setSelected(previous => on ? [...previous, key] : previous.filter(item => item !== key));
    return <section className="fields script-review"><h2>{uiText("脚本评审")}</h2><p className="hint">{uiText("从节奏、口语、创意、结构和画面动作检查当前脚本。建议经你选择后才会采用。")}</p><button disabled={busy} onClick={review}>{busy ? uiText("正在评审…") : uiText("保存并评审脚本")}</button><output role="status">{uiText(notice)}</output>
 {automatic && <details className="automatic-script-review"><summary>{uiText("自动制作评审记录")}</summary><p>{uiText("已自动采用 ")}{automatic.applied?.length??0}{uiText(" 条有原文依据的硬伤或应改建议；品味建议保留供选择。")}</p>{automatic.reason&&<p>{uiText(automatic.reason)}</p>}{automatic.applied?.map((change:any,index:number)=><div className="delivery" key={index}><small>{uiText("镜头 ")}{change.shotId} · {change.tier}</small><del>{change.before}</del><p>{change.after}</p></div>)}</details>}
 {report && <><p>{report.summary}</p>{report.verdicts.map((verdict: any) => <details key={verdict.judge}><summary>{uiText(({ pace: "节奏", voice: "口语", idea: "创意", structure: "结构", visual: "画面动作" } as any)[verdict.judge])} · {verdict.issues.length}{uiText(" 项")}</summary>{verdict.issues.map((issue: any, index: number) => <p key={index}>{issue.shotId ? uiText("镜头 ") + issue.shotId + "：" : ""}{issue.issue}<small> · {issue.tier}</small></p>)}</details>)}
 {[["narration", report.rewrites], ["description", report.descriptionRewrites]].map(([type, rows]: any) => <div key={type}>{rows.map((row: any, index: number) => {
                    const key = type + "-" + index;
                    return <label className="delivery" key={key}><span className="check-field"><input type="checkbox" aria-label={uiText("采用") + (type === "narration" ? uiText("口播") : uiText("画面")) + uiText("建议 ") + (index + 1)} checked={selected.includes(key)} onChange={e => choose(key, e.target.checked)}/>{uiText("镜头 ")}{row.shotId} · {type === "narration" ? uiText("口播") : uiText("画面动作")}</span><small>{type === "narration" ? row.voiceover : row.description}</small></label>;
                })}</div>)}
 {report.rejectedRewrites.length > 0 && <small>{report.rejectedRewrites.length}{uiText(" 条建议因改变事实或长度超限已过滤。")}</small>}
 <button disabled={!selected.length} onClick={() => {
                const patches: {
                    shotId: string;
                    narration?: string;
                    description?: string;
                }[] = [];
                for (const [type, rows] of [["narration", report.rewrites], ["description", report.descriptionRewrites]] as any) {
                    rows.forEach((row: any, index: number) => {
                        const shot = timeline.shots[row.shotId - 1];
                        if (shot && selected.includes(type + "-" + index))
                            patches.push({ shotId: shot.shotId, [type]: type === "narration" ? row.voiceover : row.description });
                    });
                }
                apply(patches);
                setNotice("已采用选中建议，可继续编辑后保存");
                setSelected([]);
            }}>{uiText("采用选中的建议")}</button></>}
 </section>;
}
