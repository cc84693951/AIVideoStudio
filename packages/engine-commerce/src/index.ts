import {
  SkuFactContractSchema,
  type SkuFactContract,
  type AspectRatio,
  type ShotSpec,
  type TextOverlayTrackItem,
  type TimelineSpec,
  snapSecondsToFrame,
} from "@platform/contracts";
import { generateAbVariantMatrix, type GeneratedVariant, type HookCandidate } from "@platform/core-ab-matrix";

/**
 * Engine B: E-Commerce Product Marketing Video Pipeline (`@platform/engine-commerce`)
 *
 * Physically isolated from `@platform/engine-topic`.
 * Owns:
 * 1. SKU Fact-Lock Contract (zero hallucinated specs/prices; strict numeric token guard)
 * 2. Clean-Room Domestic Ad-Law & Platform Compliance Scanner (GB 45438 AIGC label + Article 9 superlatives)
 * 3. Independent Multi-Spec Safe-Zone Layout Engine (`1:1` / `3:4` JD Main Video + `9:16` Seeding Video)
 */

export { CommerceSellingPointSchema, SkuFactContractSchema } from "@platform/contracts";
export type { CommerceSellingPoint, SkuFactContract } from "@platform/contracts";

export interface ComplianceIssue {
  severity: "blocker" | "warning";
  category: "ad_law_superlative" | "fake_urgency" | "unverified_number" | "missing_aigc_badge";
  matchedToken: string;
  suggestion: string;
}

const AD_LAW_SUPERLATIVES: Array<{ pattern: RegExp; suggestion: string }> = [
  { pattern: /全网最低|史上最低|最低价/g, suggestion: "改为客观机制表述，如「官方直降 / 活动到手价」" },
  { pattern: /国家级|最高级|最佳|第一品牌|绝对/g, suggestion: "删除《广告法》第9条绝对化用语，改为可核查实测参数" },
  { pattern: /100%有效|根治|零故障|永久不坏/g, suggestion: "改为实验室测试条件说明，如「实验室条件下续航…」" },
];

const FAKE_URGENCY_PATTERNS: Array<{ pattern: RegExp; suggestion: string }> = [
  { pattern: /最后一天|马上恢复原价|仅剩最后\d+件/g, suggestion: "避免无真实库存依据的虚假紧迫话术，改为明确活动起止期或标准CTA" },
];

export function scanCommerceCompliance(sku: SkuFactContract): {
  compliant: boolean;
  issues: ComplianceIssue[];
} {
  const issues: ComplianceIssue[] = [];
  const allTexts = [
    sku.golden3sHook.headline,
    sku.golden3sHook.narration,
    sku.officialPriceText,
    ...sku.sellingPoints.flatMap((sp) => [sp.headline, sp.specBadge, sp.narration]),
    sku.closingCta.headline,
    sku.closingCta.narration,
  ].join(" | ");

  for (const rule of AD_LAW_SUPERLATIVES) {
    for (const m of allTexts.matchAll(rule.pattern)) {
      issues.push({
        severity: "blocker",
        category: "ad_law_superlative",
        matchedToken: m[0],
        suggestion: rule.suggestion,
      });
    }
  }

  for (const rule of FAKE_URGENCY_PATTERNS) {
    for (const m of allTexts.matchAll(rule.pattern)) {
      issues.push({
        severity: "warning",
        category: "fake_urgency",
        matchedToken: m[0],
        suggestion: rule.suggestion,
      });
    }
  }

  // Fact-Lock Numeric Token Check: every number in copy must exist in verifiedNumbers or officialPriceText
  if (sku.verifiedNumbers.length > 0) {
    const allowedNumbers = new Set([
      ...sku.verifiedNumbers,
      ...(sku.officialPriceText.match(/\d+(?:\.\d+)?/g) ?? []),
    ]);
    const spokenNumbers = allTexts.match(/\d+(?:\.\d+)?/g) ?? [];
    for (const num of new Set(spokenNumbers)) {
      if (!allowedNumbers.has(num)) {
        issues.push({
          severity: "blocker",
          category: "unverified_number",
          matchedToken: num,
          suggestion: `数字「${num}」未在 SKU 真实参数锁列表中登记，请核实后再出片`,
        });
      }
    }
  }

  if (!sku.aigcDisclosureEnabled) {
    issues.push({
      severity: "warning",
      category: "missing_aigc_badge",
      matchedToken: "aigcDisclosureEnabled=false",
      suggestion: "国内平台（抖音/京东视频）对未标注 AI 合成语音/画面可能限流，建议开启显隐双标识",
    });
  }

  return {
    compliant: !issues.some((i) => i.severity === "blocker"),
    issues,
  };
}

interface SafeZoneLayout {
  brandY: number;
  specBadgeY: number;
  priceY: number;
  disclaimerY: number;
}

/** Dedicated per-aspect-ratio safe-zone coordinates so text never occludes the central product hero */
function getSafeZoneLayout(aspect: AspectRatio): SafeZoneLayout {
  switch (aspect) {
    case "1:1":
      return { brandY: 0.9, specBadgeY: 0.56, priceY: -0.58, disclaimerY: -0.74 };
    case "3:4":
      return { brandY: 0.92, specBadgeY: 0.52, priceY: -0.6, disclaimerY: -0.76 };
    case "9:16":
    default:
      return { brandY: 0.93, specBadgeY: 0.48, priceY: -0.62, disclaimerY: -0.78 };
  }
}

export function compileCommerceSingleTimeline(
  skuInput: SkuFactContract,
  aspectRatio: "1:1" | "3:4" | "9:16",
  fps = 30
): TimelineSpec {
  const sku = SkuFactContractSchema.parse(skuInput);
  const safe = getSafeZoneLayout(aspectRatio);
  const shots: ShotSpec[] = [];
  const overlays: TextOverlayTrackItem[] = [];
  let cursor = 0;

  // 1. Golden 0-3s Hero Hook (Product 100% Pixel-Preserved Hero Float)
  const hookDur = snapSecondsToFrame(sku.golden3sHook.durationSec, fps);
  shots.push({
    shotId: "S01_golden_hook",
    role: "hook",
    headline: sku.golden3sHook.headline, description:sku.golden3sHook.description,
    narration: sku.golden3sHook.narration,
    startSec: cursor,
    durationSec: hookDur,
    motionPreset: "hero_float",
    visualAssetPath: sku.heroAlphaPngPath,
    preserveOriginalPixels: true,
    sfxCue: "hero_shine",
  });
  cursor = snapSecondsToFrame(cursor + hookDur, fps);

  // 2. Core Selling Points (2.5D Parallax or Controlled Short I2V)
  sku.sellingPoints.forEach((sp, idx) => {
    const dur = snapSecondsToFrame(sp.durationSec, fps);
    const startSec = cursor;
    const endSec = snapSecondsToFrame(startSec + dur, fps);
    shots.push({
      shotId: `S${String(idx + 2).padStart(2, "0")}_${sp.key}`,
      role: "selling_point",
      sellingPointKey: sp.key,
      headline: sp.headline, description:sp.description,
      badgeText: sp.specBadge,
      stockQuery: sp.stockQuery,
      narration: sp.narration, voice:sp.voice,speaker:sp.speaker,
      startSec,
      durationSec: dur,
      motionPreset: sp.useControlledI2v
        ? "controlled_i2v"
        : idx % 2 === 0
          ? "parallax_push_in"
          : "detail_pan_right",
      visualAssetPath: sp.assetPath ?? sku.heroAlphaPngPath,
      preserveOriginalPixels: !sp.useControlledI2v,
      sfxCue: "spec_pop",
    });

    overlays.push({
      id: `sp_badge_${idx + 1}`,
      trackName: "核心卖点参数卡",
      text: sp.specBadge,
      startSec,
      endSec,
      normX: 0,
      normY: safe.specBadgeY,
      fontSize: 5.5,
      colorRgb: [1, 0.95, 0.78],
      bold: true,
    });
    cursor = endSec;
  });

  // 3. Closing Price & Standard Package CTA
  const ctaStart = cursor;
  const ctaDur = snapSecondsToFrame(sku.closingCta.durationSec, fps);
  const ctaEnd = snapSecondsToFrame(ctaStart + ctaDur, fps);
  shots.push({
    shotId: `S${String(shots.length + 1).padStart(2, "0")}_cta`,
    role: "cta",
    headline: sku.closingCta.headline, description:sku.closingCta.description,
    narration: sku.closingCta.narration,
    startSec: ctaStart,
    durationSec: ctaDur,
    motionPreset: "parallax_pull_out",
    visualAssetPath: sku.heroAlphaPngPath,
    preserveOriginalPixels: true,
    sfxCue: "cta_chime",
  });
  cursor = ctaEnd;

  // Brand top bar across entire video
  overlays.push({
    id: "brand_header",
    trackName: "品牌标识",
    text: `${sku.brandName} · ${sku.productName}`,
    startSec: 0,
    endSec: cursor,
    normX: 0,
    normY: safe.brandY,
    fontSize: 4.0,
    colorRgb: [0.92, 0.95, 0.98],
    bold: true,
  });

  // Editable Price & Condition Disclaimer on separate native Jianying text tracks
  overlays.push({
    id: "editable_price",
    trackName: "促销价格轨",
    text: sku.officialPriceText,
    startSec: ctaStart,
    endSec: ctaEnd,
    normX: 0,
    normY: safe.priceY,
    fontSize: 8.2,
    colorRgb: [0.94, 0.18, 0.2],
    bold: true,
  });

  overlays.push({
    id: "promo_disclaimer",
    trackName: "合规条件说明",
    text: sku.promoConditionDisclaimer,
    startSec: ctaStart,
    endSec: ctaEnd,
    normX: 0,
    normY: safe.disclaimerY,
    fontSize: 3.6,
    colorRgb: [0.75, 0.78, 0.82],
    bold: false,
  });

  // GB 45438 Explicit AIGC badge (>= 2.0s at opening) when enabled
  if (sku.aigcDisclosureEnabled) {
    overlays.push({
      id: "gb45438_aigc_badge",
      trackName: "合规标识轨",
      text: "画面含AI辅助生成",
      startSec: 0,
      endSec: Math.min(cursor, 2.5),
      normX: -0.72,
      normY: safe.brandY,
      fontSize: 3.2,
      colorRgb: [0.8, 0.82, 0.85],
      bold: false,
    });
  }

  const captions = shots.map((s, idx) => ({
    id: `jd_cap_${idx + 1}`,
    text: s.narration,
    startSec: s.startSec,
    endSec: snapSecondsToFrame(s.startSec + s.durationSec, fps),
    words: [],
  }));

  return {
    projectId: sku.skuId,
    variantId: "base",
    title: `${sku.productName}_${aspectRatio.replace(":", "x")}`,
    scenario: "commerce",
    aspectRatio,
    fps,
    totalDurationSec: cursor,
    captionPreset: "promo_price_pop",
    bgmMood: "tech_pulse",
    bgmVolume: 0.22,
    shots,
    captions,
    overlays,
  };
}

/** Compile all 3 e-commerce deliverables simultaneously (`1:1` & `3:4` JD Main Video + `9:16` Seeding Video) */
export function compileCommerceMultiSpecTimelines(sku: SkuFactContract): {
  "1:1": TimelineSpec;
  "3:4": TimelineSpec;
  "9:16": TimelineSpec;
} {
  return {
    "1:1": compileCommerceSingleTimeline(sku, "1:1"),
    "3:4": compileCommerceSingleTimeline(sku, "3:4"),
    "9:16": compileCommerceSingleTimeline(sku, "9:16"),
  };
}

export function buildCommerceAbVariants(
  sku: SkuFactContract,
  aspectRatio: "1:1" | "3:4" | "9:16",
  hookCandidates: HookCandidate[],
  variantCount = 4
): GeneratedVariant[] {
  const baseTimeline = compileCommerceSingleTimeline(sku, aspectRatio);
  return generateAbVariantMatrix({
    baseTimeline,
    hookCandidates,
    variantCount,
  });
}
