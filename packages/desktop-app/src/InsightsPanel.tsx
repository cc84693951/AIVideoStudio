import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import { uiText } from "./ui-text";
import { useState } from "react";
import type { Lane } from "./workspace";
interface Insights {
    projectCount: number;
    similarityMethod: string;
    pairs: {
        left: string;
        right: string;
        leftTitle: string;
        rightTitle: string;
        similarity: number;
    }[];
    styles: Record<string, number>;
}
export function InsightsPanel({ lane }: {
    lane: Lane;
}) {
    const [result, setResult] = useState<Insights>();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    async function inspect() {
        setBusy(true);
        try {
            const response = await fetch(SIDECAR_BASE + "/v1/insights?" + new URLSearchParams({ lane }));
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error);
            setResult(data);
            setNotice("");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    return (<section className="fields">
      <h2>{uiText("项目脚本分析")}</h2>
      <button disabled={busy} onClick={inspect}>
        {busy ? uiText("正在分析…") : uiText("分析已保存项目")}
      </button>
      {result && (<>
          <small>
            {result.projectCount}{uiText(" 个项目 · ")}{result.similarityMethod}
          </small>
          <h3>{uiText("脚本风格分布")}</h3>
          {Object.entries(result.styles).map(([style, count]) => (<div className="pair" key={style}>
              <span>{style}</span>
              <b>{count}</b>
            </div>))}
          <h3>{uiText("相似脚本")}</h3>
          {!result.pairs.length && <p>{uiText("没有发现相似度达到 55% 的脚本。")}</p>}
          {result.pairs.map((pair) => (<div className="delivery" key={pair.left + pair.right}>
              <b>{(pair.similarity * 100).toFixed(1)}%</b>
              <span>{pair.leftTitle}</span>
              <span>{pair.rightTitle}</span>
            </div>))}
        </>)}
      <small role="status">{uiText(notice)}</small>
    </section>);
}
