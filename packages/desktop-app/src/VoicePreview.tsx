import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import type { RenderStyle } from "@platform/contracts";
export function VoicePreview({ voice }: {
    voice: RenderStyle["voice"];
}) {
    const [text, setText] = useState("你好，欢迎来到我的频道。");
    const [busy, setBusy] = useState(false);
    const [audio, setAudio] = useState("");
    const [notice, setNotice] = useState("");
    async function preview() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/tts/free", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text, voice }),
            });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setAudio(result.audio);
            setNotice("试听已生成");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <label>{uiText("音色试听文案")}<input maxLength={120} value={text} onChange={(event) => setText(event.target.value)}/>
      </label>
      <button disabled={busy || !text.trim()} onClick={preview}>
        {busy ? uiText("正在生成试听…") : uiText("试听当前音色")}
      </button>
      {audio && <audio controls src={audio} style={{ width: "100%" }}/>}
      <small role="status">{uiText(notice)}</small>
    </section>);
}
