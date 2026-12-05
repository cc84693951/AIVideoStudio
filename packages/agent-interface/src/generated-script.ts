import { GeneratedScriptSchema } from "@platform/contracts";
import type {
  ScenarioType as Lane,
  ProjectSnapshot as SavedProject,
} from "@platform/contracts";

export function applyGeneratedScript(
  project: SavedProject,
  lane: Lane,
  raw: unknown,
): SavedProject {
  const result = GeneratedScriptSchema.parse(raw);
  const next = {
    ...project,
    timelineOverride: undefined,
    scriptReview:undefined,
    edits: {},
    variant: -1,
    captions: undefined,
    stems: { ...project.stems, voiceStemPath: undefined },
  };
  if (lane === "commerce") {
    if (!project.sku) throw new Error("缺少商品资料");
    return {
      ...next,
      sku: {
        ...project.sku,
        golden3sHook: { ...project.sku.golden3sHook, ...result.goldenHook },
        sellingPoints: result.shots.map((shot, index) => ({
          key: "point" + index,
          headline: shot.headline,
          specBadge: shot.badgeText || shot.headline,
          narration: shot.narration,
          stockQuery: shot.stockQuery,
          description:shot.description,
          durationSec: shot.durationSec,
          voice: shot.voice,
          speaker: shot.speaker,
          assetPath:
            project.sku!.images?.[index % (project.sku!.images?.length || 1)]
              ?.file,
          useControlledI2v: false,
        })),
        closingCta: { ...project.sku.closingCta, ...result.closingCta },
      },
    };
  }
  if (!project.topic) throw new Error("缺少主题资料");
  return {
    ...next,
    topic: {
      ...project.topic,
      openingHook: { ...project.topic.openingHook, ...result.goldenHook },
      chapters: result.shots.map((shot, index) => ({
        chapterKey: "chapter" + index,
        chapterTitle: shot.headline,
        evidenceBadge: shot.badgeText,
        narration: shot.narration,
        stockQuery: shot.stockQuery,
        durationSec: shot.durationSec,
        voice: shot.voice,
        speaker: shot.speaker,
      })),
      closingCta: { ...project.topic.closingCta, ...result.closingCta },
    },
  };
}
export function scriptRequest(
  project: SavedProject,
  lane: Lane,
  modelId: string,
  targetDurationSec: number,
) {
  const title =
    lane === "commerce" ? project.sku?.productName : project.topic?.topicTitle;
  if (!title) throw new Error("请先填写项目资料");
  return {
    scenario: lane,
    modelId,
    productOrTopicName: title,
    direction: project.direction,
    targetDurationSec: project.targetDurationSec ?? targetDurationSec,
    coreFacts:
      lane === "commerce" && project.sku
        ? [
            project.sku.factsText ?? "",
            project.sku.brandName === "未填写品牌" ? "" : project.sku.brandName,
            project.sku.officialPriceText,
            ...project.sku.sellingPoints.map((point) => point.specBadge),
            ...project.sku.verifiedNumbers,
          ]
        : (project.topic?.verifiedFactsCorpus ?? []),
  };
}
