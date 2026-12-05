import { generateAbVariantMatrix } from "@platform/core-ab-matrix";
import { invalidateStaleNarration } from "@platform/contracts";
import type {
  TimelineSpec,
  ProjectSnapshot as SavedProject,
  ScenarioType as Lane,
} from "@platform/contracts";
import {
  scanCommerceCompliance,
  buildCommerceAbVariants,
  compileCommerceSingleTimeline,
} from "@platform/engine-commerce";
import {
  auditTopicNumericClaims,
  buildTopicVariants,
  compileTopicTimeline,
} from "@platform/engine-topic";

function commerceAspect(aspect:SavedProject["aspect"]){
  if(aspect==="16:9")throw new Error("商品视频支持1:1、3:4和9:16；横屏用于主题管线");
  return aspect;
}
export function baseProjectTimeline(
  project: SavedProject,
  lane: Lane,
): TimelineSpec {
  if (project.timelineOverride) {
    if (project.timelineOverride.scenario !== lane)
      throw new Error("导入时间轴与工作台类型不匹配");
    const timeline = project.timelineOverride;
    if (
      lane === "commerce" &&
      project.sku?.aigcDisclosureEnabled &&
      !timeline.overlays.some((item) => item.id === "gb45438_aigc_badge")
    )
      return {
        ...timeline,
        overlays: [
          ...timeline.overlays,
          {
            id: "gb45438_aigc_badge",
            trackName: "合规标识轨",
            text: "画面含AI辅助生成",
            startSec: 0,
            endSec: Math.min(timeline.totalDurationSec, 2.5),
            normX: -0.72,
            normY: 0.84,
            fontSize: 3.2,
            colorRgb: [0.8, 0.82, 0.85],
            bold: false,
          },
        ],
      };
    return timeline;
  }
  if (lane === "commerce" && project.sku)
    return compileCommerceSingleTimeline(project.sku, commerceAspect(project.aspect));
  if (lane === "topic" && project.topic)
    return compileTopicTimeline(project.topic);
  throw new Error("项目缺少制作资料");
}
export function projectVariants(project: SavedProject, lane: Lane) {
  if (project.timelineOverride) {
    const timeline = baseProjectTimeline(project, lane);
    return generateAbVariantMatrix({
      baseTimeline: timeline,
      variantCount: 4,
      hookCandidates: [
        {
          id: "original",
          angleLabel: "原始开场",
          headline: timeline.shots[0].headline,
          narration: timeline.shots[0].narration,
        },
      ],
    });
  }
  if (lane === "commerce" && project.sku)
    return buildCommerceAbVariants(
      project.sku,
      commerceAspect(project.aspect),
      [project.sku.golden3sHook, ...project.sku.sellingPoints.slice(0, 2)].map(
        (item, index) => ({
          id: "hook" + index,
          angleLabel: index ? "卖点开场" : "原版开场",
          headline: item.headline,
          narration: item.narration,
        }),
      ),
      4,
    );
  if (project.topic)
    return buildTopicVariants(
      project.topic,
      [
        { id: "opening", angleLabel: "原版开场", ...project.topic.openingHook },
        ...project.topic.chapters.slice(0, 1).map((chapter) => ({
          id: chapter.chapterKey,
          angleLabel: "章节开场",
          headline: chapter.chapterTitle,
          narration: chapter.narration,
        })),
      ],
      3,
    );
  return [];
}
export function savedTimeline(
  project: SavedProject,
  lane: Lane,
  validateCopy = true,
): TimelineSpec {
  const timeline =
    (project.variant >= 0
      ? projectVariants(project, lane)[project.variant]?.timeline
      : undefined) ?? baseProjectTimeline(project, lane);
  const edited = editTimeline(
    timeline,
    lane,
    project.edits,
    project.stems,
    project.style,
    project.volume,
    project.brand,
    project.captions,
    Boolean(project.timelineOverride),
  );
  if (validateCopy) assertProjectCopy(project, edited);
  return applyProjectProductCard(edited,project.sku,project.style);
}
export function applyProjectProductCard(timeline:TimelineSpec,sku:SavedProject['sku'],style:SavedProject['style']):TimelineSpec{
  if(style?.showProductCard===false)return {...timeline,productCard:undefined};
  if(style?.showProductCard!==true||!sku)return timeline;
  return {...timeline,productCard:{name:sku.productName,price:sku.officialPriceText,imagePath:sku.heroAlphaPngPath??sku.images?.[0]?.file}};
}
export function shotEditKey(
  lane: Lane,
  timeline: TimelineSpec,
  shotId: string,
  byId = false,
) {
  if (byId)
    return [lane, timeline.projectId, timeline.variantId, shotId].join("/");
  const shot = timeline.shots.find((item) => item.shotId === shotId);
  const roleUnique =
    shot &&
    timeline.shots.filter((item) => item.role === shot.role).length === 1;
  return [
    lane,
    timeline.projectId,
    timeline.variantId,
    shot?.sellingPointKey ?? (roleUnique ? shot?.role : shotId),
  ].join("/");
}

export function editTimeline(
  timeline: TimelineSpec,
  lane: Lane,
  edits: SavedProject["edits"],
  stems: SavedProject["stems"],
  style: SavedProject["style"],
  volume: number,
  brand?: SavedProject["brand"],
  captions?: SavedProject["captions"],
  byId = false,
): TimelineSpec {
  let frame = 0;
  const shots = timeline.shots.map((shot) => {
    const key = shotEditKey(lane, timeline, shot.shotId, byId);
    const edit =
      edits[key] ??
      edits[
        [lane, timeline.projectId, timeline.variantId, shot.shotId].join("/")
      ];
    const length = Math.max(
      1,
      Math.round((edit?.durationSec ?? shot.durationSec) * timeline.fps),
    );
    const updated = {
      ...shot,
      ...edit,
      startSec: frame / timeline.fps,
      durationSec: length / timeline.fps,
    };
    frame += length;
    return updated;
  });
  const sourceTimeline = timeline;
  function remap(time: number) {
    const index = sourceTimeline.shots.findIndex(
      (shot) => time < shot.startSec + shot.durationSec,
    );
    if (index < 0) return frame / sourceTimeline.fps;
    const original = sourceTimeline.shots[index];
    return (
      shots[index].startSec +
      ((time - original.startSec) / original.durationSec) *
        shots[index].durationSec
    );
  }
  const branding = [];
  if (brand?.name)
    branding.push({
      id: "studio-brand",
      trackName: "品牌标识",
      text: brand.name,
      startSec: 0,
      endSec: frame / timeline.fps,
      normX: -0.68,
      normY: 0.86,
      fontSize: 5,
      colorRgb: [1, 3, 5].map(
        (index) => parseInt(brand.color.slice(index, index + 2), 16) / 255,
      ) as [number, number, number],
      bold: true,
    });
  if (brand?.outroText) {
    const ending = shots[shots.length - 1];
    branding.push({
      id: "studio-brand-outro",
      trackName: "品牌片尾",
      text: brand.outroText,
      startSec: ending.startSec,
      endSec: ending.startSec + ending.durationSec,
      normX: 0,
      normY: -0.45,
      fontSize: 7,
      colorRgb: [1, 1, 1] as [number, number, number],
      bold: true,
    });
  }
  return invalidateStaleNarration({
    ...timeline,
    ...stems,
    ...style,
    brand,
    bgmVolume: style?.bgmMood === "none" ? 0 : volume,
    shots,
    totalDurationSec: frame / timeline.fps,
    captions:
      captions ??
      shots.map((shot) => ({
        id: shot.shotId,
        text: shot.narration,
        startSec: shot.startSec,
        endSec: shot.startSec + shot.durationSec,
        words: [],
      })),
    overlays: [
      ...timeline.overlays
        .filter(
          (overlay) =>
            !/^(sp_badge_|topic_badge_|studio-badge-)/.test(overlay.id),
        )
        .map((overlay) => ({
          ...overlay,
          startSec: remap(overlay.startSec),
          endSec: remap(overlay.endSec),
        })),
      ...shots.flatMap((shot) => {
        if (!shot.badgeText?.trim()) return [];
        const previous = timeline.overlays.find(
          (overlay) =>
            /^(sp_badge_|topic_badge_|studio-badge-)/.test(overlay.id) &&
            Math.abs(
              overlay.startSec -
                (timeline.shots.find((item) => item.shotId === shot.shotId)
                  ?.startSec ?? -1),
            ) <
              1 / timeline.fps,
        );
        return [
          {
            id: "studio-badge-" + shot.shotId,
            trackName: lane === "commerce" ? "真实参数角标" : "章节证据角标",
            text: shot.badgeText,
            startSec: shot.startSec,
            endSec: shot.startSec + shot.durationSec,
            normX: previous?.normX ?? 0,
            normY: previous?.normY ?? (lane === "commerce" ? 0.5 : 0.8),
            fontSize: previous?.fontSize ?? 5,
            colorRgb:
              previous?.colorRgb ??
              ([0.38, 0.85, 1] as [number, number, number]),
            bold: true,
          },
        ];
      }),
      ...branding,
    ],
  });
}

export function assertProjectCopy(
  project: SavedProject,
  timeline: TimelineSpec,
) {
  if (timeline.shots.some((shot) => !shot.narration.trim()&&!shot.referenceCut))
    throw new Error("请补齐每个分镜的口播内容");
  const text = [
    ...timeline.shots.map((shot) => shot.headline + " " + shot.narration),
    ...timeline.captions.map((cue) => cue.text),
    ...timeline.overlays.map((overlay) => overlay.text),
  ].join(" ");
  if (project.sku) {
    const result = scanCommerceCompliance({
      ...project.sku,
      golden3sHook: { ...project.sku.golden3sHook, narration: text },
    });
    if (!result.compliant)
      throw new Error(
        "商品文案待核实：" +
          result.issues.map((issue) => issue.matchedToken).join("、"),
      );
  }
  if (
    project.topic &&
    !auditTopicNumericClaims({
      ...project.topic,
      openingHook: { ...project.topic.openingHook, narration: text },
    }).passed
  ) {
    throw new Error("主题文案含未核实数字");
  }
}
