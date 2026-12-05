import { uiText } from "./ui-text";
import { useState } from "react";
interface GeneratedTask {
    jobId: string;
    modelId: string;
    status: string;
    resultUrls: string[];
    errorMessage?: string;
}
export function TaskHistory({ accountId, request, apply, }: {
    apply: (file: string, kind: "image" | "audio" | "video") => void;
    accountId: string;
    request: (route: string, options: RequestInit) => Promise<Response>;
}) {
    const [items, setItems] = useState<GeneratedTask[]>([]);
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);
    async function read(route: string) {
        const response = await request(route, {});
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error || "任务读取失败");
        return data;
    }
    async function refresh(jobId?: string) {
        setBusy(true);
        try {
            if (jobId)
                await read("/v1/jobs/" + encodeURIComponent(jobId) + "/poll");
            setItems(await read("/v1/account/" + encodeURIComponent(accountId) + "/jobs"));
            setNotice("已读取已提交任务");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <h2>{uiText("生成任务记录")}</h2>
      <button disabled={busy} onClick={() => refresh()}>{uiText("读取历史任务")}</button>
      <small role="status">{uiText(notice)}</small>
      {items.map((item) => (<div key={item.jobId} className="delivery">
          <b>
            {item.modelId} · {item.status}
          </b>
          <small>{item.jobId}</small>
          {item.status === "PENDING" && (<button disabled={busy} onClick={() => refresh(item.jobId)}>{uiText("恢复查询")}</button>)}
          {item.errorMessage && <small>{item.errorMessage}</small>}
          {item.resultUrls.map((url, index) => (<div className="fields flush" key={url}>
              <input readOnly value={url} aria-label={uiText("生成结果地址")}/>
              <button disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                        const response = await request("/v1/jobs/" +
                            encodeURIComponent(item.jobId) +
                            "/download", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ index }),
                        });
                        const result = await response.json();
                        if (!response.ok)
                            throw new Error(result.error);
                        apply(result.file, result.kind);
                        setNotice("已下载并应用生成素材");
                    }
                    catch (error) {
                        setNotice((error as Error).message);
                    }
                    finally {
                        setBusy(false);
                    }
                }}>{uiText("下载并应用到当前镜头")}</button>
            </div>))}
        </div>))}
    </section>);
}
