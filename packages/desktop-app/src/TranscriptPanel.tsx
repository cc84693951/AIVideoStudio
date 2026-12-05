import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CaptionCueSchema, type CaptionCue } from "@platform/contracts";
interface Transcript {
    captions: CaptionCue[];
    voiceFile: string;
    duration: number;
    subtitleFile: string;
}
export function TranscriptPanel({ apply, }: {
    apply: (value: Transcript) => void;
}) {
    const [file, setFile] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Transcript>();
    const [notice, setNotice] = useState("");
    async function transcribe() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/media/transcript", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ file }),
            });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            data.captions = data.captions.map((cue: unknown) => CaptionCueSchema.parse(cue));
            setResult(data);
            setNotice("转写完成，可逐句修正");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    function edit(index: number, patch: Partial<CaptionCue>) {
        if (!result)
            return;
        setResult({
            ...result,
            captions: result.captions.map((cue, i) => i === index ? { ...cue, ...patch, words: [] } : cue),
        });
    }
    return (<section className="fields">
      <h2>{uiText("素材转写与字幕")}</h2>
      <label>{uiText("本机音视频文件")}<span className="path-control">
          <input value={file} onChange={(event) => setFile(event.target.value)}/>
          <button onClick={async () => {
            try {
                const selected = await invoke<string>("pick_local_media", {
                    kind: "media",
                });
                if (selected)
                    setFile(selected);
            }
            catch {
                setNotice("请粘贴音视频文件的完整路径");
            }
        }}>{uiText("浏览")}</button>
        </span>
      </label>
      <button disabled={busy || !file.trim()} onClick={transcribe}>
        {busy ? uiText("正在本机识别…") : uiText("转写音频")}
      </button>
      <small role="status">{uiText(notice)}</small>
      {result && (<>
          <small>
            {result.duration.toFixed(2)}{uiText(" 秒 · ")}{result.captions.length}{uiText(" 段")}</small>
          {result.captions.map((cue, index) => (<div className="delivery" key={cue.id}>
              <div className="pair">
                <label>{uiText("起始秒")}<input type="number" min={0} step={0.01} value={cue.startSec} onChange={(event) => edit(index, { startSec: event.target.valueAsNumber || 0 })}/>
                </label>
                <label>{uiText("结束秒")}<input type="number" min={0} step={0.01} value={cue.endSec} onChange={(event) => edit(index, { endSec: event.target.valueAsNumber || 0 })}/>
                </label>
              </div>
              <textarea aria-label={uiText("字幕 ") + (index + 1)} rows={2} value={cue.text} onChange={(event) => edit(index, { text: event.target.value })}/>
            </div>))}
          <button disabled={!result.captions.length} onClick={() => {
                const valid = result.captions.every((cue, index) => cue.text.trim() &&
                    cue.endSec > cue.startSec &&
                    cue.endSec <= result.duration + 0.05 &&
                    (index === 0 ||
                        cue.startSec >= result.captions[index - 1].endSec));
                if (!valid) {
                    setNotice("请检查字幕内容、先后顺序及起止时间");
                    return;
                }
                if (!window.confirm(uiText("将以这段音频作为旁白，按音频时长调整镜头并采用修正后的字幕，继续吗？")))
                    return;
                apply(result);
                setNotice("已采用旁白与字幕");
            }}>{uiText("采用旁白和字幕")}</button>
          <label>{uiText("原始转写字幕文件")}<input readOnly value={result.subtitleFile}/>
          </label>
        </>)}
    </section>);
}
