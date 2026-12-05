import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
const labels: Record<string, string> = { douyin: "抖音热搜", toutiao: "头条热榜", google: "Google Trends" };
export function TopicTrends({ apply }: {
    apply: (topic: {
        title: string;
        context?: string;
    }) => void;
}) {
    const [board, setBoard] = useState("cn"), [geo, setGeo] = useState("US"), [data, setData] = useState<any>(), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const controller = useRef<AbortController | undefined>(undefined);
    useEffect(() => { controller.current?.abort(); setData(undefined); setNotice(""); }, [board, geo]);
    useEffect(() => () => controller.current?.abort(), []);
    async function load() {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/api/trends?" + (board === "cn" ? "source=cn" : "geo=" + encodeURIComponent(geo)) + "&limit=20", { signal: owned.signal });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error ?? "读取选题失败");
            setData(result);
            setNotice(result.topics.length ? "已读取 " + labels[result.source] : "当前来源没有返回榜单，可稍后重试或切换地区");
        }
        catch (error) {
            if (!owned.signal.aborted)
                setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return <details className="topic-trends"><summary>{uiText("实时选题")}</summary><div className="fields flush"><div className="pair"><label>{uiText("选题榜单")}<select aria-label={uiText("选题榜单")} disabled={busy} value={board} onChange={e => setBoard(e.target.value)}><option value="cn">{uiText("国内热榜")}</option><option value="google">{uiText("海外趋势")}</option></select></label>{board === "google" && <label>{uiText("国家地区代码")}<input aria-label={uiText("选题国家地区")} disabled={busy} value={geo} maxLength={2} onChange={e => setGeo(e.target.value.toUpperCase())}/></label>}</div><button disabled={busy || board === "google" && !/^[A-Z]{2}$/.test(geo)} onClick={load}>{busy ? uiText("正在读取榜单…") : uiText("读取实时热榜")}</button>{data && <small>{labels[data.source]} · {new Date(data.updatedAt).toLocaleString()}</small>}<ol>{data?.topics.map((topic: any, index: number) => <li key={topic.title + index}><div><strong>{topic.title}</strong>{topic.traffic && <small>{uiText("热度 ")}{topic.traffic}</small>}{topic.context && <p>{topic.context}</p>}</div><button type="button" onClick={() => { apply(topic); setNotice("已填入主题，可继续编辑资料"); }}>{uiText("使用此选题")}</button></li>)}</ol><output role="status">{uiText(notice)}</output></div></details>;
}
