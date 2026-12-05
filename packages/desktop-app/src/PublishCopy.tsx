import { uiText } from "./ui-text";
import { useMemo, useState } from "react";
import type { PublishMaterial, TimelineSpec } from "@platform/contracts";
const platforms = [
    "抖音",
    "快手",
    "小红书",
    "视频号",
    "TikTok",
    "Reels",
    "Shorts",
];
export function PublishCopy({ title, timeline, value, change, request, }: {
    title: string;
    timeline: TimelineSpec;
    value: Record<string, PublishMaterial>;
    change: (platform: string, material: PublishMaterial) => void;
    request: (route: string, options: RequestInit) => Promise<Response>;
}) {
    const [platform, setPlatform] = useState("抖音");
    const [tags, setTags] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const draft = useMemo<PublishMaterial>(() => ({
        title,
        coverText: timeline.shots[0]?.headline ?? title,
        hashtags: [
            "#" + title.replace(/[^\p{L}\p{N}]/gu, ""),
            timeline.scenario === "commerce" ? "#商品分享" : "#知识分享",
        ],
        interactionGuide: platform === "小红书" ? "收藏后方便再次查看。" : "你最关注哪一点？",
        description: timeline.shots.map((shot) => shot.narration).join("\n"),
    }), [title, timeline, platform]);
    const current = value[platform] ?? draft;
    function edit(patch: Partial<PublishMaterial>) {
        change(platform, { ...current, ...patch });
    }
    async function generate() {
        setBusy(true);
        try {
            const response = await request("/v1/llm/publish", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title,
                    platform,
                    transcript: timeline.shots.map((shot) => shot.narration).join("\n"),
                }),
            });
            const result = await response.json();
            if (!response.ok)
                throw new Error(result.error);
            change(platform, result);
            setTags((previous) => ({
                ...previous,
                [platform]: result.hashtags.join(" "),
            }));
            setNotice("已生成 " + platform + " 发布物料");
        }
        catch (error) {
            setNotice((error as Error).message);
        }
        finally {
            setBusy(false);
        }
    }
    async function copy() {
        const text = [
            current.title,
            current.coverText,
            current.description,
            current.interactionGuide,
            current.hashtags.join(" "),
            current.titles?.join("\n"),
            current.commentKit?.pinned,
            current.commentKit?.objections.map(item => item.q + "\n" + item.a).join("\n\n"),
            current.commentKit?.notice,
        ]
            .filter(Boolean)
            .join("\n\n");
        try {
            await navigator.clipboard.writeText(text);
            setNotice("已复制发布物料");
        }
        catch {
            setNotice("复制失败，请选中所需字段后按 Ctrl+C");
        }
    }
    return (<section className="fields flush">
      <h2>{uiText("平台发布物料")}</h2>
      <label>{uiText("发布平台")}<select aria-label={uiText("发布平台")} value={platform} onChange={(event) => {
            setPlatform(event.target.value);
            setNotice("");
        }}>
          {platforms.map((item) => (<option key={item}>{item}</option>))}
        </select>
      </label>
      <button disabled={busy} onClick={generate}>
        {busy ? uiText("正在生成…") : uiText("AI 生成发布物料")}
      </button>
      <label>{uiText("视频标题")}<input maxLength={300} value={current.title} onChange={(event) => edit({ title: event.target.value })}/>
      </label>
      {current.titles && <div className="fields flush"><h3>{uiText("标题备选")}</h3>{current.titles.map((item, index) => <button key={index} onClick={() => edit({ title: item })}>{item}</button>)}</div>}
      {current.commentKit && <details><summary>{uiText("评论区运营文案")}</summary><label>{uiText("置顶问答")}<textarea aria-label={uiText("置顶问答")} value={current.commentKit.pinned} onChange={e => edit({ commentKit: { ...current.commentKit!, pinned: e.target.value } })}/></label>{current.commentKit.objections.map((item, index) => <div className="delivery" key={index}><b>{item.q}</b><p>{item.a}</p></div>)}<small>{current.commentKit.notice}</small></details>}
      <label>{uiText("封面文案")}<input maxLength={200} value={current.coverText} onChange={(event) => edit({ coverText: event.target.value })}/>
      </label>
      <label>{uiText("发布描述")}<textarea aria-label={uiText("发布描述")} rows={4} maxLength={6000} value={current.description} onChange={(event) => edit({ description: event.target.value })}/>
      </label>
      <label>{uiText("互动引导")}<textarea aria-label={uiText("互动引导")} rows={2} maxLength={1000} value={current.interactionGuide} onChange={(event) => edit({ interactionGuide: event.target.value })}/>
      </label>
      <label>{uiText("话题标签")}<input maxLength={2000} value={tags[platform] ?? current.hashtags.join(" ")} onChange={(event) => {
            setTags((previous) => ({
                ...previous,
                [platform]: event.target.value,
            }));
            edit({
                hashtags: event.target.value
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 20)
                    .map((tag) => tag.slice(0, 100)),
            });
        }}/>
      </label>
      <button onClick={copy}>{uiText("复制全部发布物料")}</button>
      <small role="status">{uiText(notice)}</small>
    </section>);
}
