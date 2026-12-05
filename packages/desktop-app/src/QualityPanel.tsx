import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { MasteringPanel } from "./MasteringPanel";
import { FinishingPanel } from "./FinishingPanel";
import { useState } from "react";
interface Report {
    passed: boolean;
    warnings: string[];
    reportFile: string;
    loudness?: Record<string, string>;
}
export function QualityPanel({ source }: {
    source: string;
}) {
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState<Report>();
    const [copy, setCopy] = useState("");
    const [notice, setNotice] = useState("");
    async function inspect(repair: boolean) {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/delivery/" + (repair ? "repair" : "qc"), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ source }),
            });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setReport(repair ? result.report : result);
            if (repair)
                setCopy(result.file);
            setNotice("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <h3>{uiText("成片技术检查")}</h3>
      <MasteringPanel source={source}/><FinishingPanel source={source}/>
      <div className="pair">
        <button disabled={busy} onClick={() => inspect(false)}>{uiText("检查成片")}</button>
        <button disabled={busy} onClick={() => inspect(true)}>{uiText("生成规范化副本")}</button>
      </div>
      {report && (<>
          <b>{report.passed ? uiText("技术检查通过") : uiText("有待检查项")}</b>
          {report.warnings.map((warning) => (<small key={warning}>{warning}</small>))}
          {report.loudness && (<small>{uiText("响度 ")}{report.loudness.input_i}{uiText(" LUFS · 真峰值")}{" "}
              {report.loudness.input_tp} dBTP
            </small>)}
          <label>{uiText("检查报告")}<input readOnly value={report.reportFile}/>
          </label>
        </>)}
      {copy && (<>
          <video className="delivery-video" controls preload="metadata" src={SIDECAR_BASE + "/v1/delivery/video?source=" +
                encodeURIComponent(copy)}/>
          <input readOnly aria-label={uiText("规范化副本路径")} value={copy}/>
        </>)}
      <small role="status">{busy ? uiText("正在检查与处理…") : notice}</small>
    </section>);
}
