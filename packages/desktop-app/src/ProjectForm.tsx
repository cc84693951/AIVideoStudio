import { uiText } from "./ui-text";
import type { SkuFactContract } from "@platform/engine-commerce";
import type { TopicBrief } from "@platform/engine-topic";
interface Props {
    commerce: boolean;
    sku: SkuFactContract;
    topic: TopicBrief;
    apply: (sku: SkuFactContract, topic: TopicBrief) => void;
}
export function ProjectForm({ commerce, sku, topic, apply }: Props) {
    return (<form className="fields" onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const get = (name: string) => String(form.get(name) ?? "").trim();
            if (commerce) {
                if (![get("brand"), get("title"), get("price")].every(Boolean))
                    return;
                apply({
                    ...sku,
                    factsText: get("factText"),
                    brandName: get("brand"),
                    productName: get("title"),
                    officialPriceText: get("price"),
                    verifiedNumbers: get("facts").match(/\d+(?:\.\d+)?/g) ?? [],
                }, topic);
            }
            else if (get("title")) {
                apply(sku, {
                    ...topic,
                    topicTitle: get("title"),
                    verifiedFactsCorpus: get("facts")
                        .split(/\n|，|,/)
                        .map((x) => x.trim())
                        .filter(Boolean),
                });
            }
        }}>
      {commerce && (<label>{uiText("品牌")}<input name="brand" required defaultValue={sku.brandName}/>
        </label>)}
      <label>
        {commerce ? uiText("商品名称") : uiText("主题名称")}
        <input name="title" required defaultValue={commerce ? sku.productName : topic.topicTitle}/>
      </label>
      {commerce && (<label>{uiText("价格文案")}<input name="price" required defaultValue={sku.officialPriceText}/>
        </label>)}
      {commerce && (<label>{uiText("已核实的商品资料")}<textarea aria-label={uiText("已核实的商品资料")} name="factText" rows={4} maxLength={10000} defaultValue={sku.factsText ?? ""}/>
        </label>)}
      <label>
        {commerce ? uiText("已核实参数数字") : uiText("已核实事实与数字")}
        <textarea aria-label={commerce ? uiText("已核实参数数字") : uiText("已核实事实与数字")} rows={3} name="facts" defaultValue={(commerce
            ? sku.verifiedNumbers
            : topic.verifiedFactsCorpus).join("，")}/>
      </label>
      <button>{uiText("应用项目资料")}</button>
    </form>);
}
