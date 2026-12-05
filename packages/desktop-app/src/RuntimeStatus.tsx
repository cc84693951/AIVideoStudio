import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
export function RuntimeStatus() {
    const [items, setItems] = useState<{
        id: string;
        name: string;
        ready: boolean;
        detail: string;
    }[]>([]);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    async function check() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/system/status");
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setItems(result.tools);
            setNotice("本机组件检查完成");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields">
      <h2>{uiText("本机环境")}</h2>
      <button disabled={busy} onClick={check}>
        {busy ? uiText("正在检查…") : uiText("检查运行组件")}
      </button>
      {items.map((item) => (<div className="delivery" key={item.id}>
          <b>
            {item.name} · {item.ready ? uiText("可用") : uiText("待配置")}
          </b>
          <small>{item.detail}</small>
        </div>))}
      <small role="status">{uiText(notice)}</small>
    </section>);
}
