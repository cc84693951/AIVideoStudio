import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import { SPEECH_VOICES, type ScenarioType } from "@platform/contracts";
type Shared = {
    lane: ScenarioType;
    projectId: string;
    prepare: () => Promise<boolean>;
    refresh: () => Promise<void>;
    begin: () => void;
    finish: () => void;
};
export function DubScriptPanel({ lane, projectId, prepare, refresh, begin, finish }: Shared) {
    const languages = [...new Map(SPEECH_VOICES.map(voice => [voice.language, voice.label])).entries()];
    const [target, setTarget] = useState("en"), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    async function translate() {
        setBusy(true);
        begin();
        try {
            if (!await prepare())
                throw new Error("项目保存失败，请先处理保存提示");
            const response = await fetch(SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/dub?lane=" + lane, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetLang: target }) });
            const value = await response.json();
            if (!response.ok)
                throw new Error(value.error);
            await refresh();
            setNotice("已建立翻译版本，推荐音色：" + value.recommendedVoice + "。正常导出即可生成该语言旁白。");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
            finish();
        }
    }
    return <section className="fields dub-script"><h2>{uiText("多语言版本")}</h2><p className="hint">{uiText("保留当前素材和运镜，将口播与字幕保存为新的语言版本。")}</p><label>{uiText("目标语言")}<select aria-label={uiText("翻译目标语言")} value={target} onChange={e => setTarget(e.target.value)}>{languages.map(([id, name]) => <option key={id} value={id}>{uiText(name)}</option>)}</select></label><button disabled={busy} onClick={translate}>{busy ? uiText("正在翻译…") : uiText("保存并建立翻译版本")}</button><output role="status">{uiText(notice)}</output></section>;
}
export function BackgroundMusicUpload({ lane, projectId, prepare, refresh, begin, finish }: Shared) {
    const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    async function upload(file?: File) {
        if (!file)
            return;
        if (file.size > 20 * 1024 * 1024) {
            setNotice("背景音乐不能超过20MB");
            return;
        }
        setBusy(true);
        begin();
        try {
            if (!await prepare())
                throw new Error("项目保存失败，请先处理保存提示");
            const form = new FormData();
            form.append("file", file);
            const response = await fetch(SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/bgm?lane=" + lane, { method: "POST", body: form });
            const value = await response.json();
            if (!response.ok)
                throw new Error(value.error);
            await refresh();
            setNotice("已采用背景音乐：" + value.name);
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
            finish();
        }
    }
    return <section className="fields bgm-upload"><h2>{uiText("上传背景音乐")}</h2><label className="filepick">{uiText("选择音乐文件")}<input type="file" aria-label={uiText("上传背景音乐文件")} accept=".mp3,.wav,.aac,.m4a" disabled={busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }}/></label><small>{uiText("最大20MB，混音时按当前配乐音量处理。")}</small><output role="status">{uiText(notice)}</output></section>;
}
