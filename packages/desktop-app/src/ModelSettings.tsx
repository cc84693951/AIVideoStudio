import {MODEL_SERVICE_PRESETS} from "@platform/contracts";
import { uiText } from "./ui-text";
import { useEffect, useId, useState } from "react";
interface Settings {
    localOpenAiBaseUrl: string;
    localFastScriptModel: string;
    localDefaultScriptModel: string;
    hasKey: boolean;
}
const presets=MODEL_SERVICE_PRESETS;
export function ModelSettings({ request, select, }: {
    request: (route: string, options: RequestInit) => Promise<Response>;
    select: (model: string) => void;
}) {
    const modelListId = useId();
    const [settings, setSettings] = useState<Settings>();
    const [key, setKey] = useState("");
    const [models, setModels] = useState<{
        id: string;
    }[]>([]);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    async function api(route: string, options: RequestInit) {
        const response = await request(route, options);
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error);
        return data;
    }
    useEffect(() => {
        let live = true;
        api("/v1/settings/models", {})
            .then((data) => {
            if (live) {
                setSettings(data);
                select(data.localFastScriptModel);
            }
        })
            .catch((error) => {
            if (live)
                setNotice(error.message);
        });
        return () => {
            live = false;
        };
    }, []);
    async function save(test: boolean) {
        if (!settings)
            return;
        setBusy(true);
        try {
            const result = await api("/v1/settings/models", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    localOpenAiBaseUrl: settings.localOpenAiBaseUrl,
                    localFastScriptModel: settings.localFastScriptModel,
                    localDefaultScriptModel: settings.localDefaultScriptModel,
                    localOpenAiApiKey: key || undefined,
                }),
            });
            setSettings(result);
            select(result.localFastScriptModel);
            setKey("");
            if (test) {
                const data = await api("/v1/settings/models/test", { method: "POST" });
                setModels(data.models);
                setNotice("连接成功，已读取 " + data.models.length + " 个模型");
            }
            else
                setNotice("已保存模型设置");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <h2>{uiText("脚本模型设置")}</h2>
      {!settings ? (<>
          <p>{notice || "正在读取设置…"}</p>
          <button onClick={() => {
                void api("/v1/settings/models", {})
                    .then((data) => {
                    setSettings(data);
                    select(data.localFastScriptModel);
                    setNotice("");
                })
                    .catch((error) => setNotice(error.message));
            }}>{uiText("重新读取设置")}</button>
        </>) : (<>
          <label>{uiText("服务预设")}<select aria-label={uiText("服务预设")} value="" onChange={(event) => {
                const preset = presets.find((item) => item.name === event.target.value);
                if(preset){const same=preset.url===settings.localOpenAiBaseUrl;setSettings({...settings,localOpenAiBaseUrl:preset.url,hasKey:same&&settings.hasKey});if(!same){setKey("");setModels([]);}}
            }}>
              <option value="">{uiText("选择服务或手动输入…")}</option>
              {presets.map((item) => (<option key={item.name} value={item.name}>{uiText(item.name)}</option>))}
            </select>
          </label>
          <label>{uiText("接口地址")}<input value={settings.localOpenAiBaseUrl} onChange={(event) => {setKey("");setModels([]);setSettings({...settings,localOpenAiBaseUrl:event.target.value,hasKey:false});}}/>
          </label>
          <small>{uiText("切换接口地址后，请重新填写对应服务的密钥。")}</small>
          <label>{uiText("API 密钥")}<input type="password" autoComplete="off" value={key} placeholder={settings.hasKey
                ? uiText("已保存密钥，留空继续使用") : uiText("可选，本地 Ollama 可留空")} onChange={(event) => setKey(event.target.value)}/>
          </label>
          <label>{uiText("快速脚本模型")}<input list={modelListId} value={settings.localFastScriptModel} onChange={(event) => setSettings({
                ...settings,
                localFastScriptModel: event.target.value,
            })}/>
          </label>
          <label>{uiText("高质量脚本模型")}<input list={modelListId} value={settings.localDefaultScriptModel} onChange={(event) => setSettings({
                ...settings,
                localDefaultScriptModel: event.target.value,
            })}/>
          </label>
          <datalist id={modelListId}>
            {models.map((model) => (<option key={model.id}>{model.id}</option>))}
          </datalist>
          <div className="pair">
            <button disabled={busy} onClick={() => save(false)}>{uiText("保存设置")}</button>
            <button disabled={busy} onClick={() => save(true)}>{uiText("保存并测试连接")}</button>
          </div>
          <small role="status">{uiText(notice)}</small>
        </>)}
    </section>);
}
