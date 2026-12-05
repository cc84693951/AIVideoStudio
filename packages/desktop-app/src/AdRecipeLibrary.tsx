import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { adRecipeToEditingTemplate, filterAdRecipes, recommendAdRecipes, type AdRecipe, type TimelineSpec, type ScenarioType } from "@platform/contracts";
import {AdRecipeEditor, RECIPE_STYLES} from "./AdRecipeEditor";
import {useStudioPreferences} from "./studio-preferences";
import type { EditingTemplate } from "./TemplateLibrary";
type Stored = AdRecipe & {
    id: string;
    source?: string;
};
export function AdRecipeLibrary({ lane, title, productName, timeline, category, apply }: {
    lane: ScenarioType;
    title: string;
    productName?: string;
    category?: string;
    timeline: TimelineSpec;
    apply: (value: EditingTemplate) => void;
}) {
    const [builtins, setBuiltins] = useState<Stored[]>([]), [mine, setMine] = useState<Stored[]>([]), [generated, setGenerated] = useState<AdRecipe>(), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [group, setGroup] = useState("all");
    const {language,t}=useStudioPreferences();
    const [search,setSearch]=useState(""),[page,setPage]=useState(0),[editing,setEditing]=useState<AdRecipe>();
    const filtered=filterAdRecipes(builtins,search,group),pageSize=24,pages=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=Math.min(page,pages-1);
    const recommended=recommendAdRecipes(builtins,{productName:productName??title,category,sellingPoints:timeline.shots.map(shot=>shot.narration).join(" ")});
    const name=(value:{zh:string;en?:string})=>language==="en"&&value.en?value.en:value.zh;
    function sharePack(){
        const url=URL.createObjectURL(new Blob([JSON.stringify({kind:"clipforge-ad-template-pack",version:1,templates:[...builtins,...mine]},null,2)],{type:"application/json"}));
        const anchor=document.createElement("a");anchor.href=url;anchor.download="production-recipes.json";anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    const endpoint = SIDECAR_BASE + "/api/ad-template/", query = "?lane=" + lane;
    async function api(path: string, method = "GET", body?: unknown) {
        const response = await fetch(endpoint + path + query, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
        const value = await response.json();
        if (!response.ok)
            throw new Error(value.error);
        return value;
    }
    async function load() { const [catalog, own] = await Promise.all([api("catalog"), api("mine")]); setBuiltins(catalog.templates); setMine(own.templates); }
    useEffect(() => { void load().catch(error => setNotice(error.message)); }, [lane]);
    async function action(work: () => Promise<void>) {
        setBusy(true);
        try {
            await work();
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    function useRecipe(recipe: AdRecipe) { apply(adRecipeToEditingTemplate(recipe, timeline)); setNotice("已应用：" + recipe.name.zh); }
    function share(template: AdRecipe) {
        const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: "clipforge-ad-template", version: 1, template }, null, 2)], { type: "application/json" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = template.name.zh + ".json";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const cards = (items: Stored[], custom = false) => items.map(item => <article className="recipe-card" key={item.id}><b>{name(item.name)}</b><p>{name(item.tagline)}</p><small>{item.videoMode === "live_presenter" ? uiText("真人讲解") : item.videoMode === "scene_demo" ? uiText("场景演示") : item.videoMode === "graphic_montage" ? uiText("图文混剪") : uiText("产品特写")} · {uiText(RECIPE_STYLES.find(([id])=>id===item.styleType)?.[1]??item.styleType)}</small><div className="pair"><button disabled={busy} onClick={() => useRecipe(item)}>{uiText("套用制作配方")}</button><button onClick={() => share(item)}>{uiText("分享配方")}</button><button disabled={busy} onClick={()=>setEditing(structuredClone(item))}>{t("改配方","Edit recipe")}</button></div>{custom && <div className="pair"><button disabled={busy} onClick={() => void action(async () => {
                const name = window.prompt("配方名称", item.name.zh);
                if (!name?.trim())
                    return;
                await api("mine", "PUT", { id: item.id, template: { ...item, name: { ...item.name, zh: name.trim() } } });
                await load();
                setNotice("配方名称已更新");
            })}>{uiText("重命名配方")}</button><button disabled={busy} onClick={() => void action(async () => {
                if (!window.confirm(uiText("删除这个制作配方？")))
                    return;
                await api("mine", "DELETE", { id: item.id });
                await load();
                setNotice("已删除配方");
            })}>{uiText("删除配方")}</button></div>}</article>);
    return <section className="fields ad-recipe-library"><h2>{uiText("完整制作配方")}</h2><p className="hint">{uiText("同时设置脚本方向、画面光线、运镜、字幕和配乐。文案与商品素材沿用当前项目。")}</p>
  <div className="pair"><button disabled={busy} onClick={() => void action(async () => { setNotice("正在设计制作配方…"); const value = await api("generate", "POST", { productName: productName??title, category, sellingPoints: timeline.shots.map(shot => shot.narration).join("\n") }); setGenerated(value.template); setNotice(value.warnings?.join("；") || "已生成，可先查看后套用"); })}>{uiText("AI 设计制作配方")}</button><label className="filepick">{uiText("导入共享配方")}<input type="file" aria-label={uiText("导入共享配方")} accept=".json" disabled={busy} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
                void action(async () => {
                    if (file.size > 2 * 1024 * 1024)
                        throw new Error("配方分享文件不得超过2MB");
                    const result = await api("mine", "POST", { share: await file.text() });
                    await load();
                    setNotice("已导入 " + result.templates.length + " 个制作配方");
                });
        }}/></label></div>
  <label>{uiText("配方分组")}<select aria-label={uiText("配方分组")} value={group} onChange={e => {setGroup(e.target.value);setPage(0);}}>{[["all", "全部"], ["product_show", "商品展示"], ["presenter", "真人讲解"], ["story", "剧情叙事"], ["lifestyle", "生活场景"], ["promo", "促销转化"], ["creative", "创意视觉"]].map(([id, name]) => <option key={id} value={id}>{uiText(name)}</option>)}</select></label>
  <label>{t("搜索制作配方","Search production recipes")}<input aria-label={t("搜索制作配方","Search production recipes")} value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder={t("商品、行业、风格或关键词","Product, industry, style or keyword")}/></label>
  <button disabled={busy||!builtins.length} onClick={sharePack}>{t("导出全部配方包","Export all recipes")}</button>
  <output role="status">{uiText(notice)}</output>
  {editing&&<AdRecipeEditor value={editing} change={setEditing} busy={busy} cancel={()=>setEditing(undefined)} save={()=>void action(async()=>{await api("mine","POST",{template:editing,source:"edit"});await load();setSearch("");setGroup("all");setPage(0);setEditing(undefined);setNotice(t("已另存为我的配方，原配方保留","Saved a copy. The original recipe is retained."));})}/>}
  {!search&&group==="all"&&<section className="recommended-recipes" aria-label={t("为当前商品推荐","Recommended for this product")}><h3>{t("为当前商品推荐","Recommended for this product")}</h3>{cards(recommended as Stored[])}</section>}

  {generated && <article className="recipe-card generated"><b>{generated.name.zh}</b><p>{generated.tagline.zh}</p><p>{generated.scriptHint.zh}</p><div className="pair"><button disabled={busy} onClick={() => useRecipe(generated)}>{uiText("套用生成配方")}</button><button disabled={busy} onClick={() => void action(async () => { await api("mine", "POST", { template: generated }); await load(); setGenerated(undefined); setNotice("已保存到我的制作配方"); })}>{uiText("保存生成配方")}</button></div></article>}
  <section className="builtin-recipes" aria-label={t("内置制作配方","Built-in recipes")}><h3>{uiText("内置制作配方")} · {filtered.length} / {builtins.length}</h3>{cards(filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize) as Stored[])}
  {!filtered.length&&<p>{t("没有匹配的制作配方","No matching recipes")}</p>}
  <nav className="pair" aria-label={t("配方分页","Recipe pages")}><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>{t("上一页","Previous page")}</button><span>{currentPage+1} / {pages}</span><button disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>{t("下一页","Next page")}</button></nav></section>
  <section className="my-recipes" aria-label={t("我的制作配方","My recipes")}><h3>{uiText("我的制作配方")}</h3>{!mine.length && <small>{uiText("保存生成的配方，或导入朋友分享的 JSON 文件。")}</small>}{cards(filterAdRecipes(mine,search,group) as Stored[], true)}</section>
 </section>;
}
