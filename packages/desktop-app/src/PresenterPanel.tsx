import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
import { PRESENTERS, SPEECH_VOICES, PresenterSchema, type Presenter } from "@platform/contracts";
import type { Lane } from "./workspace";
import { CharacterSheetMaker } from "./CharacterSheetMaker";
type Character = Presenter & {
    id: string;
    version: number;
};
export function PresenterPanel({ lane, value, change }: {
    lane: Lane;
    value?: Presenter;
    change: (presenter: Presenter | undefined) => void;
}) {
    const [items, setItems] = useState<Character[]>([]), [draft, setDraft] = useState<Presenter>({ ...value ?? PRESENTERS[0], referenceImages: value?.referenceImages ?? [] }), [editingId, setEditingId] = useState(""), [editingVersion, setEditingVersion] = useState<number>(), [reference, setReference] = useState(""), [busy, setBusy] = useState(false), [sheetBusy, setSheetBusy] = useState(false), [notice, setNotice] = useState(""), [preview, setPreview] = useState("");
    const audioUrl = useRef(""), alive = useRef(true);
    const endpoint = SIDECAR_BASE, suffix = "?lane=" + lane;
    async function api(route: string, method = "GET", body?: any) {
        const response = await fetch(endpoint + route + suffix, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error ?? "人物操作失败");
        return result;
    }
    async function reload() { setItems((await api("/api/characters")).characters); }
    useEffect(() => { void reload().catch(error => setNotice(error.message)); }, [lane]);
    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            if (audioUrl.current)
                URL.revokeObjectURL(audioUrl.current);
        };
    }, []);
    const choices = [...PRESENTERS.map((presenter, index) => ({ id: "preset-" + index, value: presenter })), ...items.map(item => ({ id: item.id, value: PresenterSchema.parse(item) }))];
    let selected = choices.find(item => value?.id ? item.id === value.id : item.value.name === value?.name && item.value.appearance === value?.appearance)?.id ?? "";
    if (value && !selected) {
        selected = "project-snapshot";
        choices.push({ id: selected, value });
    }
    const mediaUrl = (url: string) => /^(https?:|data:|blob:)/.test(url) ? url : url.startsWith("/api/") ? endpoint + url : endpoint + "/api/files/" + encodeURIComponent(url);
    async function perform(action: () => Promise<void>) {
        setBusy(true);
        try {
            await action();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    function loadDraft(presenter: Presenter, id: string) {
        const custom = items.find(item => item.id === id);
        setDraft({ ...presenter, referenceImages: presenter.referenceImages ?? [] });
        setEditingId(custom?.id ?? "");
        setEditingVersion(custom?.version);
    }
    async function save() {
        await perform(async () => {
            const parsed = PresenterSchema.parse(draft), saved = await api(editingId ? "/api/characters/" + encodeURIComponent(editingId) : "/api/characters", editingId ? "PATCH" : "POST", { ...parsed, expectedVersion: editingVersion });
            const presenter = PresenterSchema.parse(saved);
            setEditingId(saved.id);
            setEditingVersion(saved.version);
            setDraft(presenter);
            await reload();
            change(presenter);
            setNotice("已保存并选用人物");
        });
    }
    function addReference(url: string) {
        if (!url.trim())
            throw new Error("请填写参考图片地址");
        if (draft.referenceImages?.includes(url))
            return;
        if ((draft.referenceImages?.length ?? 0) >= 6)
            throw new Error("人物最多保留6张参考图，请先移除一张");
        setDraft(previous => ({ ...previous, referenceImages: [...(previous.referenceImages ?? []), url] }));
    }
    async function upload(files: FileList | null) {
        if (!files?.length)
            return;
        await perform(async () => {
            if ((draft.referenceImages?.length ?? 0) + files.length > 6)
                throw new Error("人物最多保留6张参考图");
            const accepted = Array.from(files);
            if (accepted.some(file => file.size > 8 * 1024 * 1024))
                throw new Error("参考图片每张不能超过8MB");
            const urls: string[] = [];
            for (const file of accepted) {
                const form = new FormData();
                form.append("file", file, file.name);
                const response = await fetch(endpoint + "/api/characters/upload" + suffix, { method: "POST", body: form }), result = await response.json();
                if (!response.ok)
                    throw new Error(result.error);
                urls.push(...(result.images ?? result.files ?? [result]).map((item: any) => item.url));
            }
            setDraft(previous => ({ ...previous, referenceImages: [...(previous.referenceImages ?? []), ...urls] }));
            setNotice("已加入参考图，保存人物后保留");
        });
    }
    async function previewVoice() {
        await perform(async () => {
            const speed = draft.voiceProfile?.speed ?? 1, percent = Math.round((speed - 1) * 100);
            const response = await fetch(endpoint + "/api/tts/free", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice: draft.voice, text: "你好，我是" + draft.name + "。这是一段声音试听。", rate: (percent >= 0 ? "+" : "") + percent + "%" }) });
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error ?? "试听失败");
            }
            const blob = await response.blob();
            if (!alive.current)
                return;
            if (audioUrl.current)
                URL.revokeObjectURL(audioUrl.current);
            audioUrl.current = URL.createObjectURL(blob);
            setPreview(audioUrl.current);
            setNotice("试听已生成");
        });
    }
    const profile = draft.voiceProfile ?? { style: "自然口播", speed: 1, emotion: "neutral" as const };
    return <section className="fields presenter-manager"><h2>{uiText("人物与口播音色")}</h2>
  <fieldset className="fields flush" disabled={busy || sheetBusy}>
   <label>{uiText("当前出镜人物")}<select aria-label={uiText("当前出镜人物")} value={selected} onChange={e => {
            const item = choices.find(item => item.id === e.target.value);
            change(item?.value);
            if (item)
                loadDraft(item.value, item.id);
        }}><option value="">{uiText("无固定人物")}</option>{choices.map(item => <option key={item.id} value={item.id}>{item.id === "project-snapshot" ? uiText("当前工程留存：") + item.value.name : item.id.startsWith("preset-") ? uiText(item.value.name) : item.value.name}</option>)}</select></label>
   <button onClick={() => { setDraft({ ...PRESENTERS[0], referenceImages: [] }); setEditingId(""); setEditingVersion(undefined); change(undefined); setNotice("正在编辑新人物"); }}>{uiText("新建人物")}</button>
   <label>{uiText("人物名称")}<input aria-label={uiText("人物名称")} maxLength={80} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
   <label>{uiText("人物简介")}<input aria-label={uiText("人物简介")} maxLength={2000} value={draft.description ?? ""} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label>
   <label>{uiText("外貌与服装描述")}<textarea aria-label={uiText("外貌与服装描述")} rows={4} maxLength={1000} value={draft.appearance} onChange={e => setDraft({ ...draft, appearance: e.target.value })}/></label>
   <label>{uiText("人物音色")}<select aria-label={uiText("人物音色")} value={draft.voice} onChange={e => setDraft({ ...draft, voice: e.target.value })}>{SPEECH_VOICES.map(voice => <option key={voice.id} value={voice.id}>{uiText(voice.label)} · {uiText(voice.name)}</option>)}{!SPEECH_VOICES.some(voice => voice.id === draft.voice) && <option value={draft.voice}>{draft.voice}</option>}</select></label>
   <label>{uiText("口播风格偏好")}<input aria-label={uiText("人物口播风格")} value={profile.style} maxLength={200} onChange={e => setDraft({ ...draft, voiceProfile: { ...profile, style: e.target.value } })}/></label>
   <div className="pair"><label>{uiText("语速")}<input aria-label={uiText("人物口播语速")} type="number" min={.8} max={1.5} step={.05} value={profile.speed ?? 1} onChange={e => setDraft({ ...draft, voiceProfile: { ...profile, speed: Number(e.target.value) } })}/></label>
   <label>{uiText("情绪偏好")}<select aria-label={uiText("人物情绪偏好")} value={profile.emotion ?? "neutral"} onChange={e => setDraft({ ...draft, voiceProfile: { ...profile, emotion: e.target.value as typeof profile.emotion } })}><option value="neutral">{uiText("自然")}</option><option value="happy">{uiText("愉快")}</option><option value="serious">{uiText("认真")}</option><option value="energetic">{uiText("有活力")}</option></select></label></div>
   <button onClick={previewVoice}>{uiText("试听当前人物声音")}</button>{preview && <audio controls src={preview} aria-label={uiText("人物声音试听")}/>}
   <label className="checkbox"><input aria-label={uiText("设为默认出镜人物")} type="checkbox" checked={draft.isDefault ?? false} onChange={e => setDraft({ ...draft, isDefault: e.target.checked })}/>{uiText("设为默认出镜人物")}</label>
   <label>{uiText("上传人物参考图")}<input aria-label={uiText("上传人物参考图")} type="file" accept=".png,.jpg,.jpeg,.webp" multiple onChange={e => { void upload(e.target.files); e.target.value = ""; }}/></label>
   <label>{uiText("参考图链接或本机路径")}<input aria-label={uiText("人物参考图地址")} value={reference} onChange={e => setReference(e.target.value)}/></label><button disabled={!reference.trim()} onClick={() => {
            try {
                addReference(reference.trim());
                setReference("");
            }
            catch (error) {
                setNotice((error as Error).message);
            }
        }}>{uiText("加入参考图片")}</button>
   <div className="character-reference-grid">{(draft.referenceImages ?? []).map((url, index) => <div key={url}><img alt={uiText("人物参考图 ") + (index + 1)} src={mediaUrl(url)}/><button onClick={() => setDraft(previous => ({ ...previous, referenceImages: previous.referenceImages?.filter((_, i) => i !== index) }))}>{uiText("移除此参考图")}</button></div>)}</div>
   <button onClick={save}>{editingId ? uiText("保存人物修改") : uiText("保存为自定义人物")}</button><button onClick={() => void reload().catch(error => setNotice(error.message))}>{uiText("刷新人物库")}</button>
   {items.map(item => <div className="delivery" key={item.id} aria-label={uiText("人物条目 ") + item.name}><strong>{item.name}{item.isDefault ? uiText(" · 默认") : ""}</strong><small>{item.description ?? item.appearance}</small><div className="row"><button onClick={() => { const presenter = PresenterSchema.parse(item); loadDraft(presenter, item.id); change(presenter); }}>{uiText("编辑人物")}</button><button onClick={() => perform(async () => {
                if (!window.confirm(uiText("从人物库删除这个人物？已有工程会保留它的快照。")))
                    return;
                await api("/api/characters/" + encodeURIComponent(item.id), "DELETE", { expectedVersion: item.version });
                await reload();
                if (editingId === item.id) {
                    setEditingId("");
                    setEditingVersion(undefined);
                }
                setNotice("已从人物库删除，已有工程保留人物资料");
            })}>{uiText("删除人物")}</button></div></div>)}
  </fieldset>
  <CharacterSheetMaker lane={lane} name={draft.name} appearance={draft.appearance} characterId={editingId || undefined} apply={addReference} onBusy={setSheetBusy} disabled={busy}/>
  <output role="status">{uiText(notice)}</output>
 </section>;
}
