import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import type { TimelineSpec } from "@platform/contracts";
import { exportPicture, type Picture, type Delivery } from "./workspace";
import { RevealFileButton } from "./RevealFileButton";
import { MotionElementsPanel } from "./MotionElementsPanel";
type Kind = "shop-qr" | "end-card" | "storyboard-grid" | "storyboard-film" | "carousel" | "carousel-cards";
export function ProductionTools({ timeline, foreground, apply, delivered, }: {
    timeline: TimelineSpec;
    foreground?: Picture;
    apply: (file: string) => void;
    delivered: (result: Delivery) => void;
}) {
    const [title, setTitle] = useState(""), [subtitle, setSubtitle] = useState(""), [shopUrl, setShopUrl] = useState(""), [images, setImages] = useState("");
    const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [result, setResult] = useState<{
        file?: string;
        image?: string;
        mp4Path?: string;
        cards?: string[];
        files?: string[];
    }>();
    async function create(kind: Kind) {
        setBusy(true);
        setNotice("正在生成生产素材…");
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/production/asset", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    kind,
                    timeline,
                    title: title.trim() || undefined,
                    subtitle,
                    shopUrl: shopUrl.trim() || undefined,
                    foreground: await exportPicture(foreground),
                    images: images
                        .split(/\r?\n/)
                        .map((x) => x.trim().replace(/^"|"$/g, ""))
                        .filter(Boolean),
                }),
            });
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            setResult(data);
            setNotice(data.cards ? "已生成 " + data.count + " 张图文卡片" : "已生成：" + (data.file ?? data.mp4Path));
            if (data.mp4Path)
                delivered({
                    title: timeline.title +
                        " · " +
                        (kind === "carousel" ? "图文轮播" : "分镜样片"),
                    mp4Path: data.mp4Path,
                    zipArchivePath: data.zipArchivePath,
                });
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields">
      <h2>{uiText("生产素材与分镜样片")}</h2>
      <p className="hint">{uiText("使用当前脚本与已选素材生成。视频保留旁白、字幕和音乐，并同时导出可编辑剪映草稿。")}</p>
      <fieldset disabled={busy} className="fields flush">
        <div className="pair">
          <button onClick={() => create("storyboard-grid")}>{uiText("生成分镜网格")}</button>
          <button onClick={() => create("storyboard-film")}>{uiText("生成分镜样片")}</button>
        </div>
        <label>{uiText("片尾标题")}<input value={title} maxLength={160} placeholder={timeline.brand?.outroText ?? timeline.title} onChange={(e) => setTitle(e.target.value)}/>
        </label>
        <label>{uiText("片尾说明")}<textarea aria-label={uiText("片尾说明")} value={subtitle} maxLength={500} onChange={(e) => setSubtitle(e.target.value)}/>
        </label>
        <label>{uiText("店铺链接")}<input type="url" value={shopUrl} placeholder="https://" onChange={(e) => setShopUrl(e.target.value)}/>
        </label>
        <div className="pair">
          <button onClick={() => create("end-card")}>{uiText("生成片尾卡")}</button>
          <button disabled={!shopUrl.trim()} onClick={() => create("shop-qr")}>{uiText("生成店铺二维码")}</button>
        </div>
        <button onClick={() => create("carousel-cards")}>{uiText("生成小红书图文卡片")}</button>
        <label>{uiText("轮播图片路径")}<textarea aria-label={uiText("轮播图片路径")} value={images} placeholder={uiText("每行一个本地图片路径，按顺序使用")} onChange={(e) => setImages(e.target.value)}/>
        </label>
        <button disabled={!images.trim()} onClick={() => create("carousel")}>{uiText("生成图文轮播视频")}</button>
      </fieldset>
      <output role="status">{uiText(notice)}</output>
      {result?.cards && <div className="carousel-results">{result.cards.map((url, index) => <figure key={url}><img src={SIDECAR_BASE + url} alt={uiText("图文卡片 ") + (index + 1)} style={{ width: "100%" }}/><figcaption>{uiText("第 ")}{index + 1}{uiText(" 张")}</figcaption><RevealFileButton file={result.files![index]}/></figure>)}</div>}
      {result?.image && (<img src={result.image} alt={uiText("生产素材预览")} style={{ maxWidth: "100%", maxHeight: 600, objectFit: "contain" }}/>)}
      {result?.file && (<>
          <button onClick={() => apply(result.file!)}>{uiText("用于当前镜头")}</button>
          <RevealFileButton file={result.file}/>
        </>)}
      {result?.mp4Path && <RevealFileButton file={result.mp4Path}/>}
      <MotionElementsPanel key={timeline.projectId} timeline={timeline} apply={apply}/>
    </section>);
}
