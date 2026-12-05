import { DownloadLink } from "./DownloadLink";
import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useRef, useState } from "react";
import type { ScenarioType } from "@platform/contracts";
export function BuyingTools({ source, projectId, lane }: {
    source: string;
    projectId: string;
    lane: ScenarioType;
}) {
    const [url, setUrl] = useState(""), [platform, setPlatform] = useState(""), [size, setSize] = useState(512), [seconds, setSeconds] = useState(3), [cta, setCta] = useState(""), [force, setForce] = useState(false), [busy, setBusy] = useState(false), [qr, setQr] = useState<any>(), [ending, setEnding] = useState<any>(), [notice, setNotice] = useState("");
    const controller = useRef<AbortController | undefined>(undefined);
    useEffect(() => { controller.current?.abort(); setEnding(undefined); setQr(undefined); }, [source]);
    useEffect(() => () => controller.current?.abort(), []);
    async function generate(kind: "shop-qr" | "end-card") {
        const owned = new AbortController();
        controller.current = owned;
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/api/project/" + encodeURIComponent(projectId) + "/" + kind + "?lane=" + lane, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source, url: url.trim() || undefined, platform: platform || undefined, size, seconds, ctaText: cta, force }), signal: owned.signal });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error ?? "购买素材生成失败");
            if (kind === "shop-qr")
                setQr(result);
            else
                setEnding(result);
            setNotice(result.warning ?? (kind === "shop-qr" ? "购买二维码已生成" : "已另存二维码片尾，原成片保留"));
        }
        catch (error) {
            setNotice(owned.signal.aborted ? "已取消购买素材处理" : (error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return <details className="delivery buying-tools"><summary>{uiText("购买二维码与片尾贴片")}</summary><div className="fields flush"><fieldset disabled={busy} className="fields flush"><label>{uiText("商品链接")}<input aria-label={uiText("购买商品链接")} value={url} onChange={e => setUrl(e.target.value)} placeholder={uiText("留空使用项目已存的商品链接")}/></label><label>{uiText("目标平台")}<select aria-label={uiText("二维码目标平台")} value={platform} onChange={e => { setPlatform(e.target.value); setForce(false); }}><option value="">{uiText("未指定")}</option>{[["douyin", "抖音"], ["kuaishou", "快手"], ["xiaohongshu", "小红书"], ["shipinhao", "视频号"], ["tiktok", "TikTok"], ["reels", "Reels"], ["shorts", "Shorts"]].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>{uiText("二维码边长")}<input aria-label={uiText("购买二维码边长")} type="number" min={128} max={2048} value={size} onChange={e => setSize(Number(e.target.value))}/></label><button onClick={() => generate("shop-qr")}>{uiText("生成购买二维码")}</button><h4>{uiText("成片最后几秒")}</h4><label>{uiText("片尾展示秒数")}<input aria-label={uiText("购买片尾秒数")} type="number" min={.5} max={10} step={.5} value={seconds} onChange={e => setSeconds(Number(e.target.value))}/></label><label>{uiText("二维码上方文字（可留空）")}<input aria-label={uiText("购买片尾文字")} value={cta} maxLength={160} onChange={e => setCta(e.target.value)}/></label>{platform === "douyin" && <><p className="hint">{uiText("此工具默认不向抖音成片烧入购买二维码；明确确认后可开启。")}</p><label className="checkbox"><input aria-label={uiText("确认抖音二维码片尾")} type="checkbox" checked={force} onChange={e => setForce(e.target.checked)}/>{uiText("确认开启二维码片尾处理")}</label></>}<button disabled={platform === "douyin" && !force} onClick={() => generate("end-card")}>{uiText("另存带二维码片尾的成片")}</button></fieldset>{busy && <button onClick={() => controller.current?.abort()}>{uiText("取消购买素材处理")}</button>}{qr && <div className="delivery"><img alt={uiText("购买二维码")} src={qr.image} style={{ maxWidth: 280, width: "100%" }}/><DownloadLink download href={SIDECAR_BASE + qr.url}>{uiText("下载购买二维码")}</DownloadLink><small>{uiText("追踪链接：")}{qr.shopLink}</small></div>}{ending && <div className="delivery"><video controls preload="metadata" src={SIDECAR_BASE + ending.url}/><DownloadLink download href={SIDECAR_BASE + ending.url}>{uiText("下载二维码片尾成片")}</DownloadLink></div>}<output role="status">{uiText(notice)}</output></div></details>;
}
