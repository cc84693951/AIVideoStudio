import { uiText } from "./ui-text";
import { useEffect, useState } from "react";
import { MetricEntrySchema, type MetricEntry, type ScriptDirection } from "@platform/contracts";
import { libraryRecords, saveLibraryRecord, type Lane } from "./workspace";
const fields = [
    ["views", "播放量"],
    ["clicks", "点击量"],
    ["likes", "点赞"],
    ["comments", "评论"],
    ["shares", "分享"],
    ["saves", "收藏"],
    ["orders", "成交订单"],
    ["revenue", "成交金额"],
    ["cost", "投放成本"],
] as const;
export function MetricsPanel({ lane, projectId, direction, }: {
    lane: Lane;
    projectId: string;
    direction?: ScriptDirection;
}) {
    const [items, setItems] = useState<{
        id: string;
        name: string;
        value: MetricEntry;
    }[]>([]);
    const [entry, setEntry] = useState<MetricEntry>({
        projectId,
        platform: "抖音",
        date: new Date().toLocaleDateString("sv-SE", {
            timeZone: "America/Los_Angeles",
        }),
        currency: "CNY",
        views: 0,
        clicks: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        orders: 0,
        revenue: 0,
        cost: 0,
    });
    const [notice, setNotice] = useState("");
    async function reload() {
        setItems((await libraryRecords<MetricEntry>(lane, "metrics")).filter((item) => item.value.projectId === projectId));
    }
    useEffect(() => {
        void reload().catch(() => setNotice("数据记录读取失败"));
    }, [lane, projectId]);
    async function save() {
        try {
            const value = MetricEntrySchema.parse({ ...entry, projectId, style: direction?.style ?? "custom", category: direction?.category, createdAt: new Date().toISOString() });
            const id = encodeURIComponent(projectId) +
                "-" +
                value.platform +
                "-" +
                value.date +
                "-" +
                value.currency;
            await saveLibraryRecord(lane, "metrics", {
                id,
                name: value.platform + " " + value.date,
                value,
            });
            await reload();
            setNotice("已保存数据记录");
        }
        catch {
            setNotice("保存失败，请检查日期与非负数字");
        }
    }
    const clickRate = entry.views
        ? (entry.clicks / entry.views) * 100
        : undefined;
    const conversion = entry.clicks
        ? (entry.orders / entry.clicks) * 100
        : undefined;
    return (<section className="fields">
      <h2>{uiText("投放数据记录")}</h2>
      <label>{uiText("平台")}<select aria-label={uiText("平台")} value={entry.platform} onChange={(event) => setEntry({
            ...entry,
            platform: event.target.value as MetricEntry["platform"],
        })}>
          {[
            "抖音",
            "快手",
            "小红书",
            "视频号",
            "TikTok",
            "Reels",
            "Shorts",
        ].map((platform) => (<option key={platform} value={platform}>{uiText(platform)}</option>))}
        </select>
      </label>
      <label>{uiText("统计日期")}<input type="date" value={entry.date} onChange={(event) => setEntry({ ...entry, date: event.target.value })}/>
      </label>
      <label>{uiText("金额币种")}<select aria-label={uiText("金额币种")} value={entry.currency} onChange={(event) => setEntry({
            ...entry,
            currency: event.target.value as MetricEntry["currency"],
        })}>
          <option value="CNY">{uiText("人民币")}</option>
          <option value="USD">{uiText("美元")}</option>
        </select>
      </label>
      {fields.map(([key, name]) => (<label key={key}>
          {uiText(name)}
          <input type="number" min={0} step={["cost", "revenue"].includes(key) ? 0.01 : 1} value={entry[key]} onChange={(event) => setEntry({ ...entry, [key]: event.target.valueAsNumber || 0 })}/>
        </label>))}
      <small>{uiText("点击率 ")}{clickRate === undefined ? "—" : clickRate.toFixed(2) + "%"}{uiText(" · 点击成交率")}{" "}
        {conversion === undefined ? "—" : conversion.toFixed(2) + "%"}
      </small>
      <button onClick={save}>{uiText("保存数据记录")}</button>
      <small role="status">{uiText(notice)}</small>
      {items.map((item) => (<div className="delivery" key={item.id}>
          <b>{item.name}</b>
          <small>
            {item.value.views}{uiText(" 次播放 · ")}{item.value.orders}{uiText(" 笔订单")}</small>
          <div className="pair">
            <button onClick={() => setEntry(item.value)}>{uiText("编辑记录")}</button>
            <button onClick={async () => {
                if (!window.confirm(uiText("删除这条数据记录，继续吗？")))
                    return;
                try {
                    await saveLibraryRecord(lane, "metrics", item, true);
                    await reload();
                }
                catch {
                    setNotice("删除失败");
                }
            }}>{uiText("删除记录")}</button>
          </div>
        </div>))}
    </section>);
}
