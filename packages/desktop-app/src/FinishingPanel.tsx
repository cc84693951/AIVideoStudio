import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import { RevealFileButton } from "./RevealFileButton";
export function FinishingPanel({ source }: {
    source: string;
}) {
    const [strength, setStrength] = useState("medium"), [grain, setGrain] = useState(true), [vignette, setVignette] = useState(true), [halation, setHalation] = useState(false), [phoneCompress, setPhoneCompress] = useState(false);
    const [seed, setSeed] = useState(42), [busy, setBusy] = useState(false), [file, setFile] = useState(""), [notice, setNotice] = useState("");
    async function create() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/delivery/native", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    source,
                    strength,
                    grain,
                    vignette,
                    halation,
                    phoneCompress,
                    seed,
                }),
            });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setFile(result.file);
            setNotice("已生成原生感副本");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<details className="delivery">
      <summary>{uiText("原生感处理")}</summary>
      <div className="fields flush">
        <label>{uiText("手持强度")}<select aria-label={uiText("手持强度")} value={strength} onChange={(e) => setStrength(e.target.value)}>
            <option value="light">{uiText("轻微")}</option>
            <option value="medium">{uiText("中等")}</option>
            <option value="strong">{uiText("明显")}</option>
          </select>
        </label>
        <label className="check-label">
          <input type="checkbox" checked={grain} onChange={(e) => setGrain(e.target.checked)}/>{uiText("细颗粒")}</label>
        <label className="check-label">
          <input type="checkbox" checked={vignette} onChange={(e) => setVignette(e.target.checked)}/>{uiText("暗角")}</label>
        <label className="check-label">
          <input type="checkbox" checked={halation} onChange={(e) => setHalation(e.target.checked)}/>{uiText("高光柔晕")}</label>
        <label className="check-label">
          <input type="checkbox" checked={phoneCompress} onChange={(e) => setPhoneCompress(e.target.checked)}/>{uiText("手机压缩质感")}</label>
        <label>{uiText("随机种子")}<input type="number" min={0} max={2147483647} value={seed} onChange={(e) => setSeed(Math.max(0, Math.min(2147483647, Math.floor(e.target.valueAsNumber || 0))))}/>
        </label>
        <button disabled={busy} onClick={create}>{uiText("生成原生感副本")}</button>
        <small role="status">{busy ? uiText("正在处理成片…") : notice}</small>
        {file && (<>
            <video controls className="delivery-video" src={SIDECAR_BASE + "/v1/delivery/video?source=" +
                encodeURIComponent(file)}/>
            <RevealFileButton file={file}/>
          </>)}
      </div>
    </details>);
}
