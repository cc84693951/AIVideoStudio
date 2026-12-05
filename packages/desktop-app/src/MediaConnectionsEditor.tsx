import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { readLocalJson } from "./local-client";
export type MediaConnection = {
    id: string;
    name: string;
    provider: string;
    baseUrl: string;
    hasKey: boolean;
};
export const MEDIA_PROVIDER_LABELS: Record<string, string> = { "atlas-cloud": "Atlas Cloud", "fal-ai": "fal.ai", replicate: "Replicate", volcengine: "火山方舟", alibaba: "阿里百炼", siliconflow: "硅基流动", openai: "OpenAI 兼容", pollinations: "Pollinations",ollama:"Ollama 本机生图" };
export function MediaConnectionsEditor({ saved }: {
    saved?: (connection?: MediaConnection) => void;
}) {
    const [items, setItems] = useState<MediaConnection[]>([]), [id, setId] = useState(""), [name, setName] = useState(""), [provider, setProvider] = useState("openai"), [baseUrl, setBaseUrl] = useState(""), [apiKey, setApiKey] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    async function load() { const data = await readLocalJson("/api/ai/settings"); setItems(data.connections); }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, []);
    async function request(body: any, method = "POST") {
        const response = await fetch(SIDECAR_BASE + "/api/ai/settings", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error);
        return data;
    }
    async function save() {
        setBusy(true);
        try {
            const value = await request({ id: id || undefined, name: name || provider, provider, baseUrl: baseUrl || undefined, apiKey });
            setApiKey("");
            setId(value.id);
            await load();
            saved?.(value);
            setNotice("媒体平台连接已加密保存");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return <section className="fields media-connections"><h2>{uiText("媒体平台连接")}</h2><p className="hint">{uiText("密钥使用当前系统账户加密保存，页面不会回显完整密钥。")}</p>
  <label>{uiText("编辑已保存连接")}<select aria-label={uiText("编辑已保存连接")} value={id} onChange={e => { const item = items.find(row => row.id === e.target.value); setId(item?.id ?? ""); setName(item?.name ?? ""); setProvider(item?.provider ?? "openai"); setBaseUrl(item?.baseUrl ?? ""); setApiKey(""); }}><option value="">{uiText("新增连接")}</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
  <label>{uiText("连接名称")}<input aria-label={uiText("媒体连接名称")} value={name} onChange={e => setName(e.target.value)}/></label>
  <label>{uiText("服务平台")}<select aria-label={uiText("媒体连接平台")} value={provider} onChange={e => setProvider(e.target.value)}>{Object.entries(MEDIA_PROVIDER_LABELS).map(([value, label]) => <option key={value} value={value}>{uiText(label)}</option>)}</select></label>
  <label>{uiText("服务地址")}<input aria-label={uiText("媒体连接地址")} value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder={uiText("留空使用官方地址")}/></label>
  <label>API Key<input aria-label={uiText("媒体连接API Key")} type="password" autoComplete="new-password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={id ? uiText("留空保留当前平台与地址的原密钥") : uiText("填写平台密钥")}/></label>
  <div className="row"><button disabled={busy} onClick={save}>{uiText("保存媒体平台连接")}</button><button disabled={busy || !id} onClick={async () => {
            setBusy(true);
            try {
                await request({ id }, "DELETE");
                setId("");
                setApiKey("");
                await load();
                saved?.();
                setNotice("已移除连接，历史任务保留");
            }
            catch (error) {
                setNotice((error as Error).message);
            }
            finally {
                setBusy(false);
            }
        }}>{uiText("移除媒体平台连接")}</button></div>
  <output role="status">{uiText(notice)}</output>
 </section>;
}
