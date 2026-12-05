import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { ReferenceCutsPanel, type ReferenceWorkflowProps } from "./ReferenceCutsPanel";
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ScriptDirection } from "@platform/contracts";
interface Reference {
    reference: string;
    duration: number;
    reportFile: string;
    transcriptionError?: string;
    shots: {
        start: number;
        end: number;
        durationSec: number;
        narration: string;
    }[];
}
export function ReferencePanel({ apply, lane, projectId, prepare, refresh, begin, finish, }: {
    apply: (reference: NonNullable<ScriptDirection["referenceStructure"]>) => void;
} & ReferenceWorkflowProps) {
    const [source, setSource] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Reference>();
    const [notice, setNotice] = useState("");
    async function analyze() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/reference/analyze", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ source, lane }),
            });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            setResult(data);
            setNotice("已分析镜头节奏与口播结构");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<><section className="fields">
      <h2>{uiText("参考视频复刻")}</h2>
      <label>{uiText("参考视频链接或本机文件")}<span className="path-control">
          <input value={source} onChange={(event) => setSource(event.target.value)}/>
          <button onClick={async () => {
            try {
                const file = await invoke<string>("pick_local_media", {
                    kind: "video",
                });
                if (file)
                    setSource(file);
            }
            catch {
                setNotice("请粘贴参考视频的完整路径");
            }
        }}>{uiText("浏览")}</button>
        </span>
      </label>
      <button disabled={busy || !source.trim()} onClick={analyze}>
        {busy ? uiText("正在分析参考…") : uiText("分析参考视频")}
      </button>
      <small role="status">{uiText(notice)}</small>
      {result && (<>
          <small>
            {result.shots.length}{uiText(" 镜头 · ")}{result.duration.toFixed(1)}{uiText(" 秒")}</small>
          {result.transcriptionError && (<small>{result.transcriptionError}</small>)}
          {result.shots.map((shot, index) => (<div className="delivery" key={index}>
              <b>
                {shot.start.toFixed(1)}—{shot.end.toFixed(1)}{uiText(" 秒")}</b>
              <p>{shot.narration || "该段未取得口播"}</p>
            </div>))}
          <button onClick={() => {
                apply(result.shots.map((shot) => ({
                    durationSec: shot.durationSec,
                    narration: shot.narration,
                })));
                setNotice("已应用参考结构，到生成页重写当前项目脚本");
            }}>{uiText("采用参考结构")}</button>
          <label>{uiText("分析报告")}<input readOnly value={result.reportFile}/>
          </label>
        </>)}
    </section><ReferenceCutsPanel lane={lane} projectId={projectId} prepare={prepare} refresh={refresh} begin={begin} finish={finish} analyzedReference={result?.reference}/></>);
}
