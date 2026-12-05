import { z } from "zod";
import { VoiceIdSchema, AspectRatioSchema } from "./core-contracts.js";

export const CommerceSellingPointSchema = z.object({
  voice: VoiceIdSchema.optional(),
  speaker: z.string().max(80).optional(),
  key: z.string().min(1),
  headline: z.string().min(1),
  specBadge: z.string().min(1),
  stockQuery: z.string().max(160).optional(),
  description:z.string().max(2000).optional(),
    narration: z.string().min(1),
  durationSec: z.number().positive().default(3.2),
  assetPath: z.string().optional(),
  useControlledI2v: z.boolean().default(false),
});
export type CommerceSellingPoint = z.infer<typeof CommerceSellingPointSchema>;

export const SkuFactContractSchema = z.object({
  factsText: z.string().max(10000).optional(),
  images: z
    .array(z.object({ name: z.string(), file: z.string() }))
    .max(5)
    .optional(),
  skuId: z.string().min(1),
  brandName: z.string().min(1),
  productName: z.string().min(1),
  heroAlphaPngPath: z.string().optional(),
  officialPriceText: z.string().min(1),
  promoConditionDisclaimer: z
    .string()
    .default("具体优惠价以商品详情页实时展示为准"),
  verifiedNumbers: z.array(z.string()).default([]),
  golden3sHook: z.object({
    headline: z.string().min(1),
    description:z.string().max(2000).optional(),
    narration: z.string().min(1),
    durationSec: z.number().min(1.5).max(3.5).default(2.6),
  }),
  sellingPoints: z.array(CommerceSellingPointSchema).min(1),
  closingCta: z.object({
    headline: z.string().default("标准套装 · 立即选购"),
    description:z.string().max(2000).optional(),
    narration: z.string().min(1),
    durationSec: z.number().positive().default(3.0),
  }),
  aigcDisclosureEnabled: z.boolean().default(true),
});
export type SkuFactContract = z.infer<typeof SkuFactContractSchema>;

export const TopicChapterSchema = z.object({
  voice: VoiceIdSchema.optional(),
  speaker: z.string().max(80).optional(),
  chapterKey: z.string().min(1),
  chapterTitle: z.string().min(1),
  description:z.string().max(2000).optional(),
    narration: z.string().min(1),
  evidenceBadge: z.string().optional(),
  stockQuery: z.string().max(160).optional(),
  durationSec: z.number().positive(),
  visualAssetPath: z.string().optional(),
});
export type TopicChapter = z.infer<typeof TopicChapterSchema>;

export const TopicBriefSchema = z.object({
  projectId: z.string().min(1),
  topicTitle: z.string().min(1),
  aspectRatio: AspectRatioSchema.default("16:9"),
  fps: z.number().int().positive().default(30),
  openingHook: z.object({
    headline: z.string().min(1),
    description:z.string().max(2000).optional(),
    narration: z.string().min(1),
    durationSec: z.number().positive().default(3.5),
  }),
  chapters: z.array(TopicChapterSchema).min(1),
  closingCta: z.object({
    headline: z.string().min(1),
    description:z.string().max(2000).optional(),
    narration: z.string().min(1),
    durationSec: z.number().positive().default(3.0),
  }),
  verifiedFactsCorpus: z.array(z.string()).default([]),
});
export type TopicBrief = z.infer<typeof TopicBriefSchema>;
