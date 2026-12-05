import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { SkuFactContractSchema, type SkuFactContract, } from "@platform/engine-commerce";
import { exportPicture, libraryRecords, saveLibraryRecord, type Picture, } from "./workspace";
interface Product {
    sku: SkuFactContract;
    picture?: Picture;
}
export function ProductLibrary({ sku, picture, open, }: {
    sku: SkuFactContract;
    picture?: Picture;
    open: (product: Product) => void;
}) {
    const [items, setItems] = useState<{
        id: string;
        name: string;
        value: Product;
    }[]>([]);
    const [notice, setNotice] = useState("");
    async function reload() {
        setItems(await libraryRecords<Product>("commerce", "products"));
    }
    useEffect(() => {
        void reload().catch(() => setNotice("商品库读取失败"));
    }, []);
    async function save() {
        try {
            const parsed = SkuFactContractSchema.parse(sku);
            const url = await exportPicture(picture);
            const response = await fetch(SIDECAR_BASE + "/api/products");
            const library = await response.json();
            if (!response.ok)
                throw new Error(library.error);
            const existing = library.products.find((product: any) => product.id === parsed.skuId);
            const saved = await fetch(SIDECAR_BASE + "/api/products" + (existing ? "/" + encodeURIComponent(parsed.skuId) : ""), { method: existing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: parsed.skuId, sku: parsed, name: parsed.productName, brandName: parsed.brandName, description: parsed.factsText ?? "", price: parsed.officialPriceText, images: parsed.images?.length ? parsed.images.map(image => "/api/files/" + encodeURIComponent(image.file)) : url ? [url] : [], expectedVersion: existing?.version }) });
            if (!saved.ok)
                throw new Error((await saved.json()).error);
            await reload();
            setNotice("已保存商品信息与原图");
        }
        catch {
            setNotice("保存失败，请检查商品信息");
        }
    }
    return (<section className="fields">
      <h2>{uiText("商品库")}</h2>
      <button onClick={save}>{uiText("将当前商品保存到商品库")}</button>
      {items.map((item) => (<div key={item.id} className="delivery">
          <b>{item.name}</b>
          <small>
            {item.value.sku.brandName} · {item.value.sku.officialPriceText}
          </small>
          <div className="pair">
            <button onClick={() => {
                if (window.confirm(uiText("载入商品会替换当前商品和分镜修改，继续吗？")))
                    open(item.value);
            }}>{uiText("载入商品")}</button>
            <button onClick={async () => {
                if (!window.confirm(uiText("从商品库删除这个商品，继续吗？")))
                    return;
                try {
                    await saveLibraryRecord("commerce", "products", item, true);
                    await reload();
                }
                catch {
                    setNotice("删除失败");
                }
            }}>{uiText("删除")}</button>
          </div>
        </div>))}
      {notice && <small role="status">{uiText(notice)}</small>}
    </section>);
}
