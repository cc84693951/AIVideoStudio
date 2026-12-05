import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import { STYLE_RECIPES, type TimelineSpec } from "@platform/contracts";
import { exportPicture, type Picture } from "./workspace";
export function AbRenderPanel({ verify, timeline, foreground, background, }: {
    verify: () => void;
    timeline: TimelineSpec;
    foreground?: Picture;
    background?: Picture;
}) {
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [count, setCount] = useState(4);
    async function submit() {
        setBusy(true);
        try {
            verify();
            const [front, back] = await Promise.all([
                exportPicture(foreground),
                exportPicture(background),
            ]);
            const items = STYLE_RECIPES.slice(0, count).map((recipe, index) => ({
                timeline: {
                    ...timeline,
                    ...recipe.style,
                    variantId: "AB-" + (index + 1),
                    title: timeline.title + " · " + recipe.name,
                },
                foreground: front,
                background: back,
            }));
            const response = await fetch(SIDECAR_BASE + "/v1/batch", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ items }),
            });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            setNotice("已加入 " + count + " 个字幕与配乐版本，可在批量任务中查看结果");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields flush">
      <h2>{uiText("A/B 成片版本")}</h2>
      <label>{uiText("版本数量")}<select aria-label={uiText("版本数量")} value={count} onChange={(event) => setCount(Number(event.target.value))}>
          <option value={2}>{uiText("2 个版本")}</option>
          <option value={4}>{uiText("4 个版本")}</option>
        </select>
      </label>
      <p className="hint">
        {STYLE_RECIPES.slice(0, count)
            .map((recipe) => recipe.name)
            .join("、")}
      </p>
      <button disabled={busy} onClick={submit}>
        {busy ? uiText("正在加入队列…") : uiText("批量渲染 A/B 版本")}
      </button>
      <small role="status">{uiText(notice)}</small>
    </section>);
}
