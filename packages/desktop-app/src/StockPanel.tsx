import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { LocalMediaLibrary } from "./LocalMediaLibrary";
import { STOCK_PROVIDERS } from "@platform/contracts";
import { StockSettings } from "./StockSettings";
import type { TimelineSpec } from "@platform/contracts";
import { useState } from "react";
interface Item {
    id: string;
    title: string;
    creator: string;
    license: string;
    licenseUrl: string;
    sourceUrl: string;
    thumbnail?: string;
    url: string;
    type: "image" | "video" | "audio";
}
export function StockPanel({ timeline, applyAssignments, select, }: {
    timeline: TimelineSpec;
    applyAssignments: (items: {
        shotId: string;
        file?: string;
        note: string;
    }[]) => void;
    select: (file: string, type: Item["type"]) => void;
}) {
    const [query, setQuery] = useState("");
    const [provider, setProvider] = useState("all");
    const [type, setType] = useState<Item["type"]>("image");
    const [items, setItems] = useState<Item[]>([]);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const selectedProvider = STOCK_PROVIDERS.find(x => x.id === provider);
    const types: readonly string[] = selectedProvider?.types ?? ["image", "video", "audio"];
    async function request(route: string, body: unknown) {
        const response = await fetch(SIDECAR_BASE + "/v1/stock/" + route, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const data = await response.json();
        if (!response.ok)
            throw new Error(data.error);
        return data;
    }
    async function search() {
        setBusy(true);
        try {
            const result = await request("search", { query, provider, type });
            setItems(result);
            setNotice(result.length
                ? "请选择素材，作者与授权信息会随下载保存"
                : "没有符合条件的素材，请调整关键词或切换来源");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function fill() {
        setBusy(true);
        try {
            const result = await request("fill", {
                timeline,
                provider,
                preferredType: type === "image" && provider !== "all" ? "image" : "auto",
            });
            applyAssignments(result.assignments);
            const matched = result.assignments.filter((item: {
                file?: string;
            }) => item.file).length;
            setNotice("已配好 " + matched + " 个镜头，其余镜头保留已有画面");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function download(item: Item) {
        setBusy(true);
        try {
            const result = await request("download", { id: item.id });
            select(result.file, item.type);
            setNotice("已下载并应用素材");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush" aria-label={uiText("免费素材检索")}>
      <LocalMediaLibrary lane={timeline.scenario} select={select}/>
      <h2>{uiText("检索免费素材")}</h2>
      <button disabled={busy ||
            !types.some((x) => x === "image" || x === "video")} onClick={fill}>{uiText("自动配画面（免费素材）")}</button>
      <label>{uiText("素材关键词")}<input value={query} maxLength={160} onChange={(event) => setQuery(event.target.value)}/>
      </label>
      <div className="pair">
        <label>{uiText("来源")}<select aria-label={uiText("来源")} value={provider} onChange={(event) => {
            const next = STOCK_PROVIDERS.find((x) => x.id === event.target.value);
            setProvider(event.target.value);
            if (next && !(next.types as readonly string[]).includes(type))
                setType(next.types[0]);
            setItems([]);
        }}>
            <option value="all">{uiText("全部可用来源（视频优先）")}</option>
            {STOCK_PROVIDERS.map((x) => (<option key={x.id} value={x.id}>
                {x.name}
                {x.key ? uiText(" · 需配置") : ""}
              </option>))}
          </select>
        </label>
        <label>{uiText("类型")}<select aria-label={uiText("类型")} value={type} onChange={(event) => {
            setType(event.target.value as Item["type"]);
            setItems([]);
        }}>
            {(["image", "video", "audio"] as const).map((kind) => (<option value={kind} key={kind} disabled={!types.includes(kind)}>
                {uiText({ image: "图片", video: "视频", audio: "音乐 / 音效" }[kind])}
              </option>))}
          </select>
        </label>
      </div>
      <button disabled={busy ||
            !query.trim() ||
            !types.includes(type)} onClick={search}>{uiText("搜索素材")}</button>
      <small>{uiText("Jamendo 音乐仅采用 CC-BY；Freesound 音效采用 CC-BY / CC0。")} {selectedProvider && <a href={selectedProvider.home} target="_blank" rel="noreferrer">{uiText("素材由 ")}{selectedProvider.name}{uiText(" 提供")}</a>}
      </small>
      <StockSettings />
      <small role="status">{busy ? uiText("正在处理素材…") : notice}</small>
      {items.map((item) => (<div className="delivery" key={item.id}>
          {item.thumbnail && (<img src={item.thumbnail} loading="lazy" alt="" style={{ maxWidth: "100%", maxHeight: 160, objectFit: "contain" }}/>)}
          <b>{item.title}</b>
          <small>
            {item.creator} · {item.license}
          </small>
          <a href={item.sourceUrl} target="_blank" rel="noreferrer">{uiText("查看来源与授权")}</a>
          <button disabled={busy} onClick={() => download(item)}>
            {item.type === "audio" ? uiText("用作背景音乐") : uiText("用于当前镜头")}
          </button>
        </div>))}
    </section>);
}
