import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useMemo, useState } from "react";
import { readLocalJson } from "./local-client";
import { navigateStudio } from "./navigation";
type Example = {
    id: string;
    lane: "commerce" | "topic";
    title: string;
    category: string;
    style: string;
    aspect: string;
    description: string;
    script: string;
    facts: string;
    thumbnailUrl: string;
    previewUrl: string;
    shotCount: number;
};
const local = (route: string) => SIDECAR_BASE + route;
export function ExamplesWorkspace() {
    const [examples, setExamples] = useState<Example[]>([]), [lane, setLane] = useState("all"), [query, setQuery] = useState(""), [style, setStyle] = useState("all"), [selected, setSelected] = useState<Example>(), [busy, setBusy] = useState(""), [notice, setNotice] = useState("");
    async function load() {
        try {
            const result = await readLocalJson<{
                examples: Example[];
            }>("/api/examples");
            setExamples(result.examples);
            setNotice("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
    }
    useEffect(() => { void load(); }, []);
    const visible = useMemo(() => examples.filter(item => (lane === "all" || item.lane === lane) && (style === "all" || item.style === style) && [item.title, item.description, item.category].join(" ").includes(query.trim())), [examples, lane, style, query]);
    async function useExample(item: Example) {
        if (busy)
            return;
        setBusy(item.id);
        setNotice("");
        try {
            const response = await fetch(local("/api/examples/" + item.id + "/create"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lane: item.lane }) });
            const value = await response.json();
            if (!response.ok)
                throw new Error(value.error);
            navigateStudio("/project/" + encodeURIComponent(value.id) + "/script?lane=" + value.lane);
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy("");
        }
    }
    return <section className="examples-workspace" aria-label={uiText("制作示例库")}><div className="examples-toolbar"><label>{uiText("搜索示例")}<input aria-label={uiText("搜索示例")} placeholder={uiText("搜索名称、用途或分类")} value={query} onChange={event => setQuery(event.target.value)}/></label><label>{uiText("制作类型")}<select aria-label={uiText("示例制作类型")} value={lane} onChange={event => setLane(event.target.value)}><option value="all">{uiText("全部类型")}</option><option value="commerce">{uiText("商品视频")}</option><option value="topic">{uiText("主题视频")}</option></select></label><label>{uiText("画面风格")}<select aria-label={uiText("示例画面风格")} value={style} onChange={event => setStyle(event.target.value)}><option value="all">{uiText("全部风格")}</option><option value="product">{uiText("商品特写")}</option><option value="mixed">{uiText("图文混剪")}</option><option value="scenario">{uiText("场景演示")}</option></select></label></div>
 <p className="examples-note">{uiText("从示例开始，替换图片与文案，制作自己的视频。")}</p>
 <div className="examples-grid">{visible.map(item => <article className="example-card" key={item.id} aria-label={uiText("示例 ") + item.title}><button className="example-cover" aria-label={uiText("预览 ") + item.title} onClick={() => setSelected(item)}><img src={local(item.thumbnailUrl)} alt={item.title}/><span className="example-play">▷</span><span className="example-aspect">{item.aspect}</span></button><div className="example-body"><small>{item.lane === "commerce" ? uiText("商品视频") : uiText("主题视频")} · {item.category} · {item.shotCount}{uiText(" 个分镜")}</small><h2>{item.title}</h2><p>{item.description}</p><div className="row"><button onClick={() => setSelected(item)}>{uiText("预览示例")}</button><button className="primary" disabled={!!busy} onClick={() => void useExample(item)}>{busy === item.id ? uiText("正在创建…") : uiText("使用此示例")}</button></div></div></article>)}</div>
 {!visible.length && examples.length > 0 && <div className="product-library-empty">{uiText("没有匹配的示例，试试其他筛选条件。")}</div>}
 <output role="status">{uiText(notice)}</output>{notice && !examples.length && <button onClick={load}>{uiText("重新读取示例")}</button>}
 {selected && <dialog open className="example-preview" aria-label={uiText("示例预览")}><header><h2>{selected.title}</h2><button aria-label={uiText("关闭示例预览")} onClick={() => setSelected(undefined)}>×</button></header><div className="example-preview-content"><figure><video key={selected.id} src={local(selected.previewUrl)} poster={local(selected.thumbnailUrl)} controls autoPlay playsInline loop/><figcaption>{uiText("运镜预览 · 演示素材可替换")}</figcaption></figure><div><h3>{uiText("示例脚本")}</h3>{selected.script.split("\n").map((line, index) => <p key={index}><small>{String(index + 1).padStart(2, "0")}</small> {line}</p>)}<details><summary>{uiText("事实资料")}</summary><p>{selected.facts}</p></details><button className="primary" disabled={!!busy} onClick={() => void useExample(selected)}>{uiText("使用此示例")}</button></div></div></dialog>}
 </section>;
}
