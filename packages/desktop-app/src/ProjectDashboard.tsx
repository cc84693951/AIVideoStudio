import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { StudioSidebar } from "./StudioSidebar";
import { TopicTrends } from "./TopicTrends";
import { useEffect, useState } from "react";
import { navigateStudio, type StudioRoute } from "./navigation";
import type { Lane } from "./workspace";
import { readLocalJson } from "./local-client";
type ImageItem = {
    name: string;
    file: string;
    url: string;
};
type Project = {
    id: string;
    lane: Lane;
    name: string;
    productName: string;
    status: string;
    updatedAt?: string;
    snapshot?: any;
    videoUrl?: string;
};
const endpoint = SIDECAR_BASE;
const categories = ["美妆护肤", "食品零食", "家居日用", "服饰鞋包", "数码 3C"];
const styles = [
    "情景短剧",
    "反转剧场",
    "街头采访",
    "剧情故事",
    "开箱测评",
    "物品拟人",
    "对比测评",
    "达人口播",
    "痛点种草",
    "场景安利",
];
const modes = [
    ["product_closeup", "产品特写", "以商品原图展示细节"],
    ["graphic_montage", "图文混剪", "图文卡片与素材交替"],
    ["scene_demo", "场景演示", "围绕使用环境组织画面"],
    ["live_presenter", "真人出镜", "固定人物出镜讲解"],
];
export function ProjectDashboard({ route }: {
    route: StudioRoute;
}) {
    const [projects, setProjects] = useState<Project[]>([]), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [query, setQuery] = useState(""), [projectLane, setProjectLane] = useState("all");
    const [input, setInput] = useState<"images" | "link" | "topic">("images"), [name, setName] = useState(""), [facts, setFacts] = useState(""), [images, setImages] = useState<ImageItem[]>([]), [productUrl, setProductUrl] = useState(""), [price, setPrice] = useState(""), [brand, setBrand] = useState("");
    const [method, setMethod] = useState("free"), [duration, setDuration] = useState(30), [mode, setMode] = useState("product_closeup"), [style, setStyle] = useState(""), [category, setCategory] = useState(""), [audience, setAudience] = useState(""), [platform, setPlatform] = useState("抖音"), [reference, setReference] = useState("");
    const [serviceReady, setServiceReady] = useState(false);
    const [serviceNotice, setServiceNotice] = useState("正在连接本地工作台…");
    const [tab, setTab] = useState("projects");
    const expanded = route.kind === "new" || route.kind === "topic" || route.kind === "clone";
    const topic = input === "topic" || route.kind === "topic";
    async function request(path: string, body?: unknown) {
        if (body === undefined)
            return readLocalJson(path);
        const response = await fetch(endpoint + path, body
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            }
            : {});
        const value = await response.json();
        if (!response.ok)
            throw new Error(value.error);
        return value;
    }
    async function load() {
        setServiceNotice("正在读取项目…");
        try {
            const rows = await Promise.all(["commerce", "topic"].map((lane) => request("/api/project?lane=" + lane)));
            setServiceReady(true);
            setServiceNotice("");
            setProjects(rows.flat().sort((a: Project, b: Project) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")));
        }
        catch (e) {
            setServiceReady(false);
            setServiceNotice((e as Error).message);
        }
    }
    useEffect(() => {
        void load();
    }, [route.kind]);
    useEffect(() => {
        if (route.kind === "topic") {
            setInput("topic");
            setMode("graphic_montage");
        }
        else if (route.kind === "new" || route.kind === "clone")
            setInput("images");
    }, [route.kind]);
    async function upload(files: FileList | null) {
        if (!files?.length || !serviceReady || busy)
            return;
        if (files.length + images.length > 5) {
            setNotice("最多选择5张商品图片");
            return;
        }
        if (Array.from(files).some((file) => file.size > 8 * 1024 * 1024 ||
            !["image/png", "image/jpeg", "image/webp"].includes(file.type))) {
            setNotice("请选择8MB以内的PNG、JPEG或WebP图片");
            return;
        }
        setBusy(true);
        try {
            const form = new FormData();
            form.set("projectId", crypto.randomUUID());
            Array.from(files).forEach((file) => form.append("files", file));
            const response = await fetch(endpoint + "/api/upload?lane=commerce", {
                method: "POST",
                body: form,
            }), result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setImages((previous) => [
                ...previous,
                ...result.files.map((file: any) => ({
                    name: file.name,
                    file: file.file,
                    url: endpoint + file.url,
                })),
            ]);
            setNotice("");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function ingest() {
        setBusy(true);
        setNotice("正在读取商品信息…");
        try {
            const value = await request("/api/ingest/product", { url: productUrl });
            setName(value.productName);
            setFacts(value.productDescription);
            setPrice(value.priceText);
            setBrand(value.brandName ?? "");
            setImages(value.productImages.map((url: string) => ({
                name: "商品图片",
                file: url,
                url,
            })));
            setNotice("已读取页面资料，可以修改后继续");
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function create(auto: boolean) {
        setBusy(true);
        setNotice(route.kind === "clone" ? "正在分析参考结构…" : "正在建立项目…");
        try {
            const lane: Lane = topic ? "topic" : "commerce";
            let referenceStructure;
            let analyzedReference: string | undefined;
            if (route.kind === "clone" && reference.trim()) {
                if (!images.length)
                    throw new Error("请先上传复刻需要的商品图");
                const analyzed = await request("/api/replicate/analyze", {
                    source: reference.trim(),
                });
                analyzedReference = analyzed.reference;
                referenceStructure = analyzed.shots.map((shot: any) => ({
                    durationSec: shot.durationSec,
                    narration: shot.narration,
                }));
            }
            const project = await request("/api/project?lane=" + lane, {
                lane,
                name: name.trim(),
                productName: name.trim(),
                productDescription: facts,
                images: topic
                    ? undefined
                    : images.map(({ name, file }) => ({ name, file })),
                price: price || undefined,
                brandName: brand || undefined,
                productCategory: category || undefined,
                style: style || undefined,
                audience: audience || undefined,
                platform,
                videoMode: mode,
                targetDurationSec: duration,
                referenceStructure,
                sourceType: route.kind === "clone" ? "clone" : undefined,
                sourceVideoUrl: analyzedReference || reference || undefined,
            });
            if (analyzedReference)
                await request("/api/project/" + encodeURIComponent(project.id) + "/reference-cuts?lane=" + lane, { reference: analyzedReference });
            setNotice("");
            navigateStudio("/project/" +
                encodeURIComponent(project.id) +
                (analyzedReference ? "/reference?lane=" : auto && method === "free" ? "/video?lane=" : "/production?lane=") +
                lane +
                (auto && method === "free" && !analyzedReference ? "&auto=free" : ""));
        }
        catch (e) {
            setNotice((e as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    const links = [
        ["工作台", "/"],
        ["参考片复刻", "/project/clone"],
        ["我的项目", "/projects"],
        ["制作示例", "/examples/showcase"],
        ["商品库", "/products"],
        ["主播库", "/presenters"],
        ["批量任务", "/batch"],
        ["素材实验室", "/media-lab"],
        ["NeoWoW", "/neowow"],
    ];
    const title = {
        home: "工作台",
        projects: "我的项目",
        new: "新建带货项目",
        topic: "一句话主题成片",
        clone: "参考片复刻",
        showcase: "制作示例",
        missing: "页面未找到",
        workbench: "工作台",
        presenters: "主播库",
        products: "商品库",
        settings: "设置",
    }[route.kind];
    const filtered = projects.filter((project) => (projectLane === "all" || project.lane === projectLane) &&
        [project.name, project.productName].some((value) => value?.toLowerCase().includes(query.toLowerCase())));
    return (<div className="project-shell">
      <StudioSidebar disabled={busy}/>
      <main className="project-content">
        <header>
          <div>
            <h1>{uiText(title)}</h1>
            {expanded && (<p>
                {topic
                ? uiText("输入主题和事实资料，制作有旁白、字幕与画面的短视频。") : uiText("上传商品图片并填写资料，按风格建立完整的制作项目。")}
              </p>)}
          </div>
          <button onClick={() => navigateStudio("/project/new")}>{uiText("新建项目")}</button>
        </header>
        {serviceNotice && <div className="home-service" role="status">
          <span>{serviceNotice}</span><button onClick={() => void load()}>{uiText("重新连接")}</button>
        </div>}
        {route.kind === "missing" ? (<button onClick={() => navigateStudio("/")}>{uiText("返回工作台")}</button>) : (<>
            {route.kind !== "projects" && (<div className={"home-workspace " + (expanded ? "expanded" : "")}>
                <section className="home-create">
                  <h2>{expanded ? uiText("制作资料") : uiText("新建项目")}</h2>
                  <div className="home-form">
                    {!expanded && (<div className="home-tabs">
                        {([
                        ["images", "商品图片"],
                        ["link", "商品链接"],
                        ["topic", "文字主题"],
                    ] as const).map(([id, label]) => (<button key={id} className={input === id ? "active" : ""} onClick={() => setInput(id)}>
                            {uiText(label)}
                          </button>))}
                      </div>)}
                    {!topic && (<>
                        {input !== "link" && (<label className="home-upload" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
                            e.preventDefault();
                            void upload(e.dataTransfer.files);
                        }}>
                            <strong>{uiText("拖入商品图，或点击上传")}</strong>
                            <span>{uiText("最多5张 PNG / JPEG / WebP")}</span>
                            <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={!serviceReady || busy || !serviceReady} onChange={(e) => {
                            void upload(e.target.files);
                            e.target.value = "";
                        }}/>
                          </label>)}
                        {images.length > 0 && (<div className="home-images">
                            {images.map((image, index) => (<div key={image.file}>
                                <img src={image.url} alt={image.name}/>
                                <button aria-label={uiText("移除图片 ") + (index + 1)} disabled={!serviceReady || busy || !serviceReady} onClick={() => setImages(images.filter((_, i) => i !== index))}>
                                  ×
                                </button>
                              </div>))}
                          </div>)}
                        {(input === "link" || expanded) && (<label>{uiText("商品链接")}<div className="home-inline">
                              <input aria-label={uiText("商品链接")} value={productUrl} placeholder={uiText("https:// 商品页链接")} onChange={(e) => setProductUrl(e.target.value)}/>
                              <button disabled={!serviceReady || busy || !productUrl.trim()} onClick={ingest}>{uiText("一键导入")}</button>
                            </div>
                          </label>)}
                      </>)}
                    {route.kind === "clone" && (<label>{uiText("参考视频路径或链接")}<input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={uiText("本地视频路径或公开视频链接")}/>
                      </label>)}
                    {topic && <TopicTrends apply={item => { setName(item.title); setFacts(item.context ?? ""); }}/>}
                    <div className={expanded ? "" : "home-form-pair"}>
                      <label>
                        {topic ? uiText("视频主题") : uiText("商品名称")}
                        <input aria-label={topic ? uiText("视频主题") : uiText("商品名称")} value={name} maxLength={200} placeholder={topic ? uiText("例如：在家手冲咖啡") : uiText("填写商品名称")} onChange={(e) => setName(e.target.value)}/>
                      </label>
                      <label>
                        {topic ? uiText("事实资料与创作要求") : uiText("商品卖点")}
                        <textarea aria-label={topic ? uiText("事实资料与创作要求") : uiText("商品卖点")} value={facts} maxLength={10000} placeholder={uiText("填写已核实的信息或需要表达的内容")} onChange={(e) => setFacts(e.target.value)}/>
                      </label>
                    </div>
                    {expanded && (<>
                        <details className="home-more">
                          <summary>{uiText("更多商品信息与受众定位")}</summary>
                          <div className="home-form-pair">
                            {!topic && (<>
                                <label>{uiText("品牌")}<input value={brand} onChange={(e) => setBrand(e.target.value)}/>
                                </label>
                                <label>{uiText("真实价格")}<input value={price} onChange={(e) => setPrice(e.target.value)}/>
                                </label>
                                <label>{uiText("商品品类")}<select aria-label={uiText("商品品类")} value={category} onChange={(e) => setCategory(e.target.value)}>
                                    <option value="">{uiText("自动选择")}</option>
                                    {categories.map((x) => (<option key={x} value={x}>{uiText(x)}</option>))}
                                  </select>
                                </label>
                              </>)}
                            <label>{uiText("目标受众")}<input value={audience} onChange={(e) => setAudience(e.target.value)}/>
                            </label>
                            <label>{uiText("发布平台")}<select aria-label={uiText("发布平台")} value={platform} onChange={(e) => setPlatform(e.target.value)}>
                                {[
                        "抖音",
                        "快手",
                        "小红书",
                        "视频号",
                        "TikTok",
                        "Reels",
                        "Shorts",
                    ].map((x) => (<option key={x} value={x}>{uiText(x)}</option>))}
                              </select>
                            </label>
                          </div>
                        </details>
                        <h3>{uiText("选择视频配置")}</h3>
                        <div className="home-choice-row" aria-label={uiText("目标时长")}>
                          {[15, 30, 60].map((x) => (<button key={x} className={duration === x ? "active" : ""} onClick={() => setDuration(x)}>
                              {x}s
                            </button>))}
                        </div>
                        <div className="home-choice-grid">
                          {modes.map(([id, label, detail]) => (<button key={id} className={mode === id ? "active" : ""} onClick={() => setMode(id)}>
                              <b>{uiText(label)}</b>
                              <small>{uiText(detail)}</small>
                            </button>))}
                        </div>
                        <h3>{uiText("脚本风格")}</h3>
                        <div className="home-choice-grid">
                          {(topic
                        ? [
                            "知识科普",
                            "情感故事",
                            "生活方式",
                            "励志金句",
                            "旅行风光",
                        ]
                        : styles).map((x) => (<button key={x} className={style === x ? "active" : ""} onClick={() => setStyle(x)}>
                              {uiText(x)}
                            </button>))}
                          <button className={!style ? "active" : ""} onClick={() => setStyle("")}>{uiText("智能推荐")}</button>
                        </div>
                      </>)}
                    <label>{uiText("制作方式")}</label>
                    <div className="home-choice-grid">
                      <button className={method === "free" ? "active" : ""} onClick={() => setMethod("free")}>
                        <b>{uiText("素材混剪")}</b>
                        <small>{uiText("本地与免费素材，TTS旁白和字幕")}</small>
                      </button>
                      <button className={method === "ai" ? "active" : ""} onClick={() => setMethod("ai")}>
                        <b>{uiText("模型生成")}</b>
                        <small>{uiText("进入模型工作台选择图片与视频生成")}</small>
                      </button>
                    </div>
                    <div className="home-create-actions">
                      <button className="home-primary" disabled={!serviceReady || busy ||
                    !name.trim() ||
                    (!topic && images.length === 0)} onClick={() => create(true)}>
                        {busy
                    ? uiText("正在处理…") : method === "free"
                    ? uiText("开始制作 →") : uiText("进入模型制作 →")}
                      </button>
                      <button disabled={!serviceReady || busy || !name.trim()} onClick={() => create(false)}>{uiText("创建并编辑")}</button>
                    </div>
                    <output role="status">{uiText(notice)}</output>
                  </div>
                </section>
                {!expanded && (<section className="home-reference">
                    <h2>{uiText("参考片复刻")}</h2>
                    <div className="home-reference-images">
                      <figure>
                        <img src={new URL("./media/pocket.png", import.meta.url).href} alt={uiText("商品展示")}/>
                        <figcaption>{uiText("00:00 · 商品展示")}</figcaption>
                      </figure>
                      <figure>
                        <img src={new URL("./media/studio.jpg", import.meta.url).href} alt={uiText("场景细节")}/>
                        <figcaption>{uiText("00:06 · 场景细节")}</figcaption>
                      </figure>
                      <figure>
                        <span>{uiText("关注细节")}<br />{uiText("了解商品")}</span>
                        <figcaption>{uiText("00:13 · 行动引导")}</figcaption>
                      </figure>
                    </div>
                    <p>{uiText("分析参考视频的节奏、镜头与口播，为当前商品建立制作结构。")}</p>
                    <button onClick={() => navigateStudio("/project/clone")}>{uiText("导入参考视频 →")}</button>
                  </section>)}
              </div>)}
            {!expanded && (<section className="home-projects">
                <div className="home-section-heading">
                  <h2>
                    {route.kind === "projects" ? uiText("项目与作品") : uiText("最近项目")}
                  </h2>
                  <button onClick={() => navigateStudio(route.kind === "projects"
                    ? "/project/new"
                    : "/projects")}>
                    {route.kind === "projects" ? uiText("新建项目") : uiText("查看全部 →")}
                  </button>
                </div>
                {route.kind === "projects" && (<>
                    <div className="home-tabs">
                      <button className={tab === "projects" ? "active" : ""} onClick={() => setTab("projects")}>{uiText("项目")}</button>
                      <button className={tab === "works" ? "active" : ""} onClick={() => setTab("works")}>{uiText("作品")}</button>
                    </div>
                    <div className="home-form-pair">
                      <input aria-label={uiText("搜索项目")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={uiText("搜索项目名称")}/>
                      <select aria-label={uiText("项目类型")} value={projectLane} onChange={(e) => setProjectLane(e.target.value)}>
                        <option value="all">{uiText("全部项目")}</option>
                        <option value="commerce">{uiText("商品项目")}</option>
                        <option value="topic">{uiText("主题项目")}</option>
                      </select>
                    </div>
                  </>)}
                {!filtered.length && (<div className="home-empty">
                    <h3>{uiText("开始你的第一个项目")}</h3>
                    <p>{uiText("商品图片、文字主题和参考视频都可以成为创作起点。")}</p>
                    <button onClick={() => navigateStudio("/project/topic")}>{uiText("新建主题视频")}</button>
                  </div>)}
                <div className="home-project-grid">
                  {filtered
                    .filter((project) => tab !== "works" || project.videoUrl)
                    .slice(0, route.kind === "projects" ? undefined : 6)
                    .map((project) => (<button className="home-project-card" key={project.lane + "/" + project.id} onClick={() => navigateStudio("/project/" +
                        encodeURIComponent(project.id) +
                        (tab === "works" ? "/video" : "/script") +
                        "?lane=" +
                        project.lane)}>
                        <span className={"home-project-art " + project.lane}>
                          {(project.snapshot?.foreground?.url || project.snapshot?.sku?.images?.[0]?.file) ? <img alt={project.name || project.productName} src={project.snapshot.foreground?.url || endpoint + "/api/files/" + encodeURIComponent(project.snapshot.sku.images[0].file)}/> : project.lane === "commerce" ? uiText("商品") : uiText("主题")}
                        </span>
                        <b>{project.name || project.productName}</b>
                        <small>
                          {project.status === "done" ? uiText("已有成片") : uiText("继续制作")}{" "}
                          ·{" "}
                          {project.lane === "commerce"
                        ? uiText("商品视频") : uiText("主题视频")}
                        </small>
                      </button>))}
                </div>
              </section>)}
          </>)}
      </main>
    </div>);
}
