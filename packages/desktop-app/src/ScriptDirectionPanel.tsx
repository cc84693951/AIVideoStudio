import { uiText } from "./ui-text";
import type { ScriptDirection } from "@platform/contracts";
const choices = {
    category: ["美妆护肤", "食品零食", "家居日用", "服饰鞋包", "数码 3C"],
    style: [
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
    ],
    hook: ["视觉冲击", "悬念提问", "反差对比", "利益承诺", "情感共鸣"],
    platform: ["抖音", "快手", "小红书", "视频号", "TikTok", "Reels", "Shorts"],
};
const labels = {
    category: "商品品类",
    style: "脚本风格",
    hook: "开场策略",
    platform: "发布平台",
};
export function ScriptDirectionPanel({ commerce, value, change, }: {
    commerce: boolean;
    value: ScriptDirection;
    change: (next: ScriptDirection) => void;
}) {
    return (<fieldset className="fields">
      <legend>{uiText("脚本创作方向")}</legend>
      <label>{uiText("视频模式")}<select aria-label={uiText("视频模式")} value={value.videoMode ?? "product"} onChange={(event) => change({
            ...value,
            videoMode: event.target.value as ScriptDirection["videoMode"],
        })}>
          <option value="product">{uiText("产品特写")}</option>
          <option value="mixed">{uiText("图文混剪")}</option>
          <option value="scenario">{uiText("场景演示")}</option>
          <option value="presenter">{uiText("真人出镜")}</option>
        </select>
      </label>
      {(Object.keys(choices) as Array<keyof typeof choices>)
            .filter((key) => commerce || key !== "category")
            .map((key) => (<label key={key}>
            {uiText(labels[key])}
            <select aria-label={uiText(labels[key])} value={value[key] ?? ""} onChange={(e) => change({ ...value, [key]: e.target.value || undefined })}>
              <option value="">{uiText("自动选择")}</option>
              {value[key]&&!(key==="style"&&!commerce?["知识科普","情感故事","生活方式","励志金句","旅行风光"]:choices[key]).includes(value[key]!)&&<option value={value[key]}>{uiText(value[key]!)}</option>}
              {(key === "style" && !commerce
                ? ["知识科普", "情感故事", "生活方式", "励志金句", "旅行风光"]
                : choices[key]).map((item) => (<option key={item} value={item}>{uiText(item)}</option>))}
            </select>
          </label>))}
      <label>{uiText("目标受众")}<input maxLength={200} value={value.audience ?? ""} onChange={(e) => change({ ...value, audience: e.target.value })}/>
      </label>
      {commerce && (<label>{uiText("受众预算范围")}<input maxLength={100} value={value.priceRange ?? ""} onChange={(e) => change({ ...value, priceRange: e.target.value })}/>
        </label>)}
      <label>{uiText("输出语言")}<select aria-label={uiText("脚本输出语言")} value={value.locale ?? "zh"} onChange={e => change({ ...value, locale: e.target.value as "zh" | "en" })}><option value="zh">{uiText("中文")}</option><option value="en">English</option></select></label>
      <label>{uiText("补充创作要求")}<textarea aria-label={uiText("补充创作要求")} maxLength={2000} value={value.requirements ?? ""} onChange={e => change({ ...value, requirements: e.target.value })}/></label>
    </fieldset>);
}
