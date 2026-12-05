import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { navigateStudio } from "./navigation";
import { readLocalJson } from "./local-client";
const categories: Record<string, string> = { beauty: "美妆护肤", food: "食品饮料", home: "家居生活", fashion: "服饰穿搭", tech: "数码科技", other: "其他" };
type Product = {
    id: string;
    version?: number;
    name: string;
    category: string;
    description: string;
    brandName: string;
    price: string;
    targetAudience: string;
    images: string[];
    videoCount?: number;
};
const empty = (): Product => ({ id: crypto.randomUUID(), name: "", category: "other", description: "", brandName: "", price: "", targetAudience: "", images: [] });
export function ProductsWorkspace() {
    const [products, setProducts] = useState<Product[]>([]), [draft, setDraft] = useState<Product>(empty), [editing, setEditing] = useState(false), [query, setQuery] = useState(""), [category, setCategory] = useState("all"), [source, setSource] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
    const endpoint = SIDECAR_BASE;
    async function api(route: string, method: string, body?: any) {
        const response = await fetch(endpoint + route, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const result = await response.json();
        if (!response.ok)
            throw new Error(result.error ?? "商品操作失败");
        return result;
    }
    async function load() {
        setProducts((await readLocalJson<{
            products: Product[];
        }>("/api/products")).products);
    }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, []);
    async function perform(action: () => Promise<void>) {
        setBusy(true);
        try {
            await action();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function upload(files: FileList | null) {
        if (!files?.length)
            return;
        const accepted = Array.from(files);
        await perform(async () => {
            if (draft.images.length + accepted.length > 5)
                throw new Error("每个商品最多5张图片");
            if (accepted.some(file => file.size > 8 * 1024 * 1024))
                throw new Error("每张商品图最多8MB");
            const form = new FormData();
            form.append("productId", draft.id);
            for (const file of accepted)
                form.append("file", file, file.name);
            const response = await fetch(endpoint + "/api/products/upload", { method: "POST", body: form }), result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setDraft(previous => ({ ...previous, images: [...previous.images, ...result.files.map((file: any) => file.url)] }));
            setNotice("商品图片已上传，保存商品后保留");
        });
    }
    async function save() { await perform(async () => { await api(draft.version ? "/api/products/" + encodeURIComponent(draft.id) : "/api/products", draft.version ? "PATCH" : "POST", { ...draft, expectedVersion: draft.version }); await load(); setEditing(false); setNotice("商品资料已保存"); }); }
    async function create(product: Product) { await perform(async () => { const project = await api("/api/project", "POST", { productId: product.id }); navigateStudio("/project/" + encodeURIComponent(project.id) + "/script?lane=commerce"); }); }
    const visible = products.filter(product => (category === "all" || product.category === category) && [product.name, product.description, product.brandName].some(value => value?.toLowerCase().includes(query.toLowerCase())));
    const media = (url: string) => url.startsWith("/api/") ? endpoint + url : url;
    return <section className="products-workspace"><div className="product-library-toolbar"><label>{uiText("搜索商品")}<input aria-label={uiText("搜索商品")} placeholder={uiText("名称、品牌或卖点")} value={query} onChange={e => setQuery(e.target.value)}/></label><label>{uiText("商品分类筛选")}<select aria-label={uiText("商品分类筛选")} value={category} onChange={e => setCategory(e.target.value)}><option value="all">{uiText("全部分类")}</option>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{uiText(label)}</option>)}</select></label><button className="primary" disabled={busy} onClick={() => { setDraft(empty()); setSource(""); setEditing(true); setNotice(""); }}>{uiText("新增商品")}</button></div>
  {editing && <section className="fields product-library-editor" aria-label={uiText("商品编辑")}><div className="row"><h2>{draft.version ? uiText("编辑商品") : uiText("新增商品")}</h2><button disabled={busy} onClick={() => setEditing(false)}>{uiText("取消商品编辑")}</button></div><fieldset disabled={busy} className="fields flush">
   <div className="product-link-import"><label>{uiText("商品链接")}<input aria-label={uiText("导入商品链接")} type="url" value={source} onChange={e => setSource(e.target.value)} placeholder={uiText("粘贴商品详情页链接")}/></label><button disabled={!source.trim()} onClick={() => perform(async () => {
                const result = await api("/api/ingest/product", "POST", { url: source });
                const item = result.product ?? result;
                if (!item)
                    throw new Error("链接没有返回商品资料");
                setDraft(previous => ({ ...previous, name: item.title ?? item.productName ?? previous.name, description: item.description ?? item.productDescription ?? previous.description, price: item.priceText ?? previous.price, brandName: item.brandName ?? previous.brandName }));
                setNotice("已读取链接资料，请核对并保存");
            })}>{uiText("读取商品链接")}</button></div>
   <div className="pair"><label>{uiText("商品名称")}<input aria-label={uiText("商品名称")} maxLength={120} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><label>{uiText("商品分类")}<select aria-label={uiText("商品分类")} value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })}>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{uiText(label)}</option>)}</select></label></div>
   <div className="pair"><label>{uiText("品牌")}<input aria-label={uiText("商品品牌")} value={draft.brandName} onChange={e => setDraft({ ...draft, brandName: e.target.value })}/></label><label>{uiText("价格")}<input aria-label={uiText("商品价格")} value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} placeholder={uiText("价格或真实活动条件")}/></label></div>
   <label>{uiText("卖点与真实参数")}<textarea aria-label={uiText("商品卖点")} rows={4} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })}/></label><label>{uiText("目标人群")}<input aria-label={uiText("商品目标人群")} value={draft.targetAudience} onChange={e => setDraft({ ...draft, targetAudience: e.target.value })}/></label>
   <label>{uiText("商品图片（最多5张）")}<input aria-label={uiText("上传商品图片")} type="file" accept=".png,.jpg,.jpeg,.webp" multiple onChange={e => { void upload(e.target.files); e.target.value = ""; }}/></label><div className="product-library-images">{draft.images.map((url, index) => <figure key={url}><img alt={uiText("待保存商品图 ") + (index + 1)} src={media(url)}/><button onClick={() => setDraft({ ...draft, images: draft.images.filter((_, i) => i !== index) })}>{uiText("移除商品图 ")}{index + 1}</button></figure>)}</div>
   <button className="primary" disabled={!draft.name.trim()} onClick={save}>{uiText("保存商品资料")}</button>
  </fieldset></section>}
  <output role="status">{uiText(notice)}</output><p className="hint">{uiText("共 ")}{products.length}{uiText(" 个商品 · 当前显示 ")}{visible.length}{uiText(" 个")}</p><div className="product-library-grid">{visible.map(product => <article key={product.id} className="product-library-card" aria-label={uiText("商品条目 ") + product.name}><div className="product-library-cover">{product.images[0] ? <img alt={product.name} src={media(product.images[0])}/> : <span>{uiText("暂无商品图")}</span>}</div><div className="product-library-card-body"><small>{uiText(categories[product.category])}</small><h2>{product.name}</h2><strong>{product.price}</strong><p>{product.description || "尚未填写卖点"}</p><small>{product.targetAudience || "未指定人群"} · {product.videoCount ?? 0}{uiText(" 个关联项目")}</small><div className="row"><button disabled={busy} className="primary" onClick={() => create(product)}>{uiText("用此商品制作视频")}</button><button disabled={busy} onClick={() => { setDraft(product); setEditing(true); setSource(""); }}>{uiText("编辑商品")}</button><button disabled={busy} onClick={() => perform(async () => {
                if (!window.confirm(uiText("删除这个商品？已有工程会保留商品资料。")))
                    return;
                await api("/api/products/" + encodeURIComponent(product.id), "DELETE", { expectedVersion: product.version });
                await load();
                setNotice("已从商品库删除，已有工程保留商品资料");
            })}>{uiText("删除商品")}</button></div></div></article>)}</div>{!products.length && !editing && <div className="product-library-empty"><h2>{uiText("先添加一个商品")}</h2><p>{uiText("保存真实参数和原图，后续制作可以直接复用。")}</p></div>}
 </section>;
}
