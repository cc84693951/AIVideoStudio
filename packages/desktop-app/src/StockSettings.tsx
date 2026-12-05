import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { STOCK_PROVIDERS } from "@platform/contracts";
type Status = {
    id: string;
    configured: boolean;
}[];
export function StockSettings() {
    const [statuses, setStatuses] = useState<Status>([]);
    const [provider, setProvider] = useState("pixabay"), [key, setKey] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
    async function request(body?: unknown) {
        const response = await fetch(SIDECAR_BASE + "/v1/settings/stock", body
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            }
            : {});
        const value = await response.json();
        if (!response.ok)
            throw new Error(value.error);
        setStatuses(value);
    }
    useEffect(() => {
        request().catch((e) => setNotice(e.message));
    }, []);
    async function save(remove = false) {
        setBusy(true);
        try {
            await request({ provider, key: remove ? "" : key });
            setKey("");
            setNotice(remove ? "已移除本地密钥；环境变量配置仍可生效" : "已保存素材源配置");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<details className="delivery">
      <summary>{uiText("素材源密钥设置")}</summary>
      <label>{uiText("素材服务")}<select aria-label={uiText("素材服务")} value={provider} onChange={(e) => {
            setProvider(e.target.value);
            setKey("");
            setNotice("");
        }}>
          {STOCK_PROVIDERS.filter((x) => x.key).map((x) => (<option value={x.id} key={x.id}>
              {x.name} ·{" "}
              {statuses.find((s) => s.id === x.id)?.configured
                ? uiText("已配置") : uiText("未配置")}
            </option>))}
        </select>
      </label>
      <label>
        {provider === "jamendo" ? "Client ID" : "API Key"}
        <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)}/>
      </label>
      <a target="_blank" rel="noreferrer" href={STOCK_PROVIDERS.find((x) => x.id === provider)?.home}>{uiText("打开服务配置说明")}</a>
      <div className="pair">
        <button disabled={busy || !key.trim()} onClick={() => save()}>{uiText("保存密钥")}</button>
        <button disabled={busy} onClick={() => save(true)}>{uiText("移除本地密钥")}</button>
      </div>
      <small role="status">{uiText(notice)}</small>
    </details>);
}
