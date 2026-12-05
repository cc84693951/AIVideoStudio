export { scriptGuidance } from "./script-guidance.js";
import { CameraSettingsSchema, LookSchema } from "./visual-direction.js";
export * from "./visual-direction.js";
import { z } from "zod";

export const MICROSECONDS_PER_SECOND = 1_000_000;

export function snapSecondsToFrame(seconds: number, fps = 30): number {
  return Math.round(seconds * fps) / fps;
}

export function secondsToUs(seconds: number, fps = 30): number {
  const snapped = snapSecondsToFrame(seconds, fps);
  return Math.round(snapped * MICROSECONDS_PER_SECOND);
}

export function usToSeconds(us: number): number {
  return us / MICROSECONDS_PER_SECOND;
}

export const AspectRatioSchema = z.enum(["9:16", "3:4", "1:1", "16:9"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const ScenarioTypeSchema = z.enum(["topic", "commerce"]);
export type ScenarioType = z.infer<typeof ScenarioTypeSchema>;

export const CaptionPresetIdSchema = z.enum([
  "karaoke_highlight",
  "bold_punchcard",
  "clean_editorial",
  "promo_price_pop",
]);
export type CaptionPresetId = z.infer<typeof CaptionPresetIdSchema>;

export const BgmMoodSchema = z.enum([
  "upbeat",
  "tech_pulse",
  "warm_lifestyle",
  "cinematic_focus",
  "none",
]);
export type BgmMood = z.infer<typeof BgmMoodSchema>;

export function resolveCanvasSize(aspectRatio: AspectRatio): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case "9:16":
      return { width: 1080, height: 1920 };
    case "3:4":
      return { width: 1080, height: 1440 };
    case "1:1":
      return { width: 1080, height: 1080 };
    case "16:9":
      return { width: 1920, height: 1080 };
  }
}

export const WordTimestampSchema = z.object({
  word: z.string().min(1),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
});
export type WordTimestamp = z.infer<typeof WordTimestampSchema>;

export const CaptionCueSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  startSec: z.number().nonnegative(),
  endSec: z.number().positive(),
  words: z.array(WordTimestampSchema).default([]),
});
export type CaptionCue = z.infer<typeof CaptionCueSchema>;

export const ShotMotionPresetSchema = z.enum([
  "static_locked",
  "parallax_push_in",
  "parallax_pull_out",
  "detail_pan_right",
  "hero_float",
  "controlled_i2v",
]);
export type ShotMotionPreset = z.infer<typeof ShotMotionPresetSchema>;

export const VoiceIdSchema = z.string().regex(/^[A-Za-z]{2,3}-[A-Za-z]{2,8}-[A-Za-z0-9-]{1,50}Neural$/,"请输入有效的Edge神经音色ID");
export const PresenterSchema = z.object({
  id:z.string().max(200).optional(),
  name: z.string().trim().min(1).max(80),
  appearance: z.string().trim().min(1).max(1000),
  voice: VoiceIdSchema,
  description:z.string().max(2000).optional(),
  referenceImages:z.array(z.string().min(1)).max(6).optional(),
  voiceProfile:z.object({style:z.string().max(200),speed:z.number().min(.8).max(1.5).optional(),emotion:z.enum(["neutral","happy","serious","energetic"]).optional()}).optional(),
  isDefault:z.boolean().optional(),
});
export type Presenter = z.infer<typeof PresenterSchema>;
export const PRESENTERS: Presenter[] = [
  {
    name: "邻家姐姐",
    appearance:
      "A fictional adult woman in her thirties, casual home clothing, natural skin texture, slight facial asymmetry, warm relaxed expression.",
    voice: "zh-CN-XiaoxiaoNeural",
  },
  {
    name: "通勤上班族",
    appearance:
      "A fictional adult office worker in her late twenties, practical commuter clothing, natural makeup, realistic pores and an approachable expression.",
    voice: "zh-CN-XiaoyiNeural",
  },
  {
    name: "理工男生",
    appearance:
      "A fictional adult man in his thirties, simple everyday shirt, realistic skin texture, slight facial asymmetry, thoughtful calm expression.",
    voice: "zh-CN-YunxiNeural",
  },
  {
    name: "实在大叔",
    appearance:
      "A fictional adult man in his forties, everyday clothing, natural age lines, realistic skin and a straightforward expression.",
    voice: "zh-CN-YunjianNeural",
  },
  {
    name: "活力店员",
    appearance:
      "A fictional adult retail worker in her twenties, casual store uniform, natural skin and a lively friendly expression.",
    voice: "zh-CN-XiaoyiNeural",
  },
  {
    name: "专业讲解员",
    appearance:
      "A fictional adult presenter in his thirties, understated professional clothing, natural skin texture and a composed expression.",
    voice: "zh-CN-YunyangNeural",
  },
];

export const ShotSpecSchema = z.object({
  voice: VoiceIdSchema.optional(),
  voiceRate:z.number().min(.8).max(1.5).optional(),
  speaker: z.string().max(80).optional(),
  shotId: z.string().min(1),
  role: z.enum(["hook", "selling_point", "evidence", "scene", "cta"]),
  sellingPointKey: z.string().optional(),
  stockQuery: z.string().max(160).optional(),
  narration: z.string().min(1),
  headline: z.string().default(""),
  badgeText: z.string().optional(),
  description:z.string().max(2000).optional(),
  startSec: z.number().nonnegative(),
  durationSec: z.number().positive(),
  camera: CameraSettingsSchema.optional(),
  motionPreset: ShotMotionPresetSchema.default("parallax_push_in"),
  visualAssetPath: z.string().optional(),
  visualFit:z.enum(["product","cover"]).optional(),
  referenceCut:z.object({
    start:z.number().nonnegative(),end:z.number().positive(),productImage:z.string().min(1),locked:z.boolean(),
    segment:z.object({path:z.string().min(1),offset:z.number().nonnegative()}).optional(),
  }).optional(),
  preserveOriginalPixels: z.boolean().default(true),
  sfxCue: z.string().optional(),
});
export type ShotSpec = z.infer<typeof ShotSpecSchema>;

export const TextOverlayTrackItemSchema = z.object({
  id: z.string().min(1),
  trackName: z.string().min(1),
  text: z.string().min(1),
  startSec: z.number().nonnegative(),
  endSec: z.number().positive(),
  normX: z.number().min(-1).max(1).default(0),
  normY: z.number().min(-1).max(1).default(0),
  fontSize: z.number().positive().default(7),
  colorRgb: z.tuple([z.number(), z.number(), z.number()]).default([1, 1, 1]),
  bold: z.boolean().default(true),
});
export type TextOverlayTrackItem = z.infer<typeof TextOverlayTrackItemSchema>;

export const RenderStyleSchema = z
  .object({
    transitionMode: z.enum(["cut","auto","fade","smoothleft"]).default("auto"),
    motionGraphics: z.boolean().optional(),
    look: LookSchema.optional(),
    captionPreset: CaptionPresetIdSchema,
    captionMode: z.enum(["sentence", "rapid", "karaoke"]).default("sentence"),
    bgmMood: BgmMoodSchema,
    bgmVolume: z.number().min(0).max(1),
    ducking: z.boolean().default(true),
    sourceAudioVolume: z.number().min(0).max(1).optional(),
    showProductCard: z.boolean().optional(),
    voice: VoiceIdSchema.default("zh-CN-XiaoxiaoNeural"),
    voiceRate:z.number().min(.8).max(1.5).optional(),
    quality: z.enum(["fast", "standard", "high"]).default("high"),
  })
  .strict();
export type RenderStyle = z.infer<typeof RenderStyleSchema>;

export const StyleRecipeSchema = z
  .object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(80),
    style: RenderStyleSchema,
  })
  .strict();
export type StyleRecipe = z.infer<typeof StyleRecipeSchema>;

export const STYLE_RECIPES: StyleRecipe[] = [
  {
    version: 1,
    name: "带货重击",
    style: RenderStyleSchema.parse({
      captionPreset: "bold_punchcard",
      captionMode: "rapid",
      bgmMood: "tech_pulse",
      bgmVolume: 0.18,
    }),
  },
  {
    version: 1,
    name: "卡拉OK逐字",
    style: RenderStyleSchema.parse({
      captionPreset: "karaoke_highlight",
      captionMode: "karaoke",
      bgmMood: "upbeat",
      bgmVolume: 0.16,
    }),
  },
  {
    version: 1,
    name: "纪实极简",
    style: RenderStyleSchema.parse({
      captionPreset: "clean_editorial",
      bgmMood: "cinematic_focus",
      bgmVolume: 0.12,
    }),
  },
  {
    version: 1,
    name: "标准通用",
    style: RenderStyleSchema.parse({
      captionPreset: "promo_price_pop",
      bgmMood: "warm_lifestyle",
      bgmVolume: 0.18,
    }),
  },
];

export const BrandSettingsSchema = z.object({
  name: z.string().max(80).default(""),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#FFFFFF"),
  logoPath: z.string().optional(),
  outroText: z.string().max(160).default(""),
});
export type BrandSettings = z.infer<typeof BrandSettingsSchema>;

export const VoiceBindingSchema = z.object({
  file: z.string().min(1),
  input: z.string().min(1).max(1_000_000),
});

export const TimelineSpecSchema = z.object({
  projectId: z.string().min(1),
  variantId: z.string().default("base"),
  title: z.string().min(1),
  scenario: ScenarioTypeSchema,
  aspectRatio: AspectRatioSchema,
  fps: z.number().int().positive().default(30),
  totalDurationSec: z.number().positive(),
  captionPreset: CaptionPresetIdSchema.default("karaoke_highlight"),
  transitionMode: z.enum(["cut","auto","fade","smoothleft"]).optional(),
  motionGraphics: z.boolean().optional(),
  look: LookSchema.optional(),
  brand: BrandSettingsSchema.optional(),
  exportAudioStems:z.boolean().optional(),
  productCard:z.object({imagePath:z.string().optional(),name:z.string().max(160),price:z.string().max(200)}).optional(),
  captionMode: z.enum(["sentence", "rapid", "karaoke"]).optional(),
  ducking: z.boolean().optional(),
  sourceAudioVolume: z.number().min(0).max(1).optional(),
  voice: RenderStyleSchema.shape.voice.optional(),
  voiceRate:RenderStyleSchema.shape.voiceRate,
  quality: RenderStyleSchema.shape.quality.optional(),
  bgmMood: BgmMoodSchema.default("tech_pulse"),
  bgmFilePath: z.string().optional(),
  bgmVolume: z.number().min(0).max(1).default(0.22),
  voiceStemPath: z.string().optional(),
  voiceBinding: VoiceBindingSchema.optional(),
  sfxStemPath: z.string().optional(),
  sourceAudioStemPath: z.string().optional(),
  plateVideoPath: z.string().optional(),
  shots: z.array(ShotSpecSchema).min(1),
  captions: z.array(CaptionCueSchema).default([]),
  overlays: z.array(TextOverlayTrackItemSchema).default([]),
});
export type TimelineSpec = z.infer<typeof TimelineSpecSchema>;

// ============================================================================
// Upstream Routing, Activation & Two-Phase Credit Billing Schemas
// ============================================================================

export const UpstreamProviderIdSchema = z.enum([
  "auto",
  "local-openai",
  "neowow",
]);
export type UpstreamProviderId = z.infer<typeof UpstreamProviderIdSchema>;

export const ModelKindSchema = z.enum([
  "image",
  "video_i2v",
  "tts_clone",
  "llm_script",
]);
export type ModelKind = z.infer<typeof ModelKindSchema>;

export const BillingQuoteRequestSchema = z.object({
  accountId: z.string().min(1),
  deviceFingerprint: z.string().min(6),
  provider: UpstreamProviderIdSchema.default("auto"),
  kind: ModelKindSchema,
  modelId: z.string().min(1),
  prompt: z.string().default(""),
  aspectRatio: AspectRatioSchema.default("9:16"),
  resolution: z
    .enum(["480p", "720p", "1080p", "1K", "2K", "4K"])
    .default("720p"),
  quality: z.enum(["low", "medium", "high"]).default("medium"),
  durationSec: z.number().positive().optional(),
  imageCount: z.number().int().positive().default(1),
  transparentBackground: z.boolean().default(false),
  referenceImageUrls: z.array(z.string()).default([]),
  referenceAudioUrls: z.array(z.string()).max(3).default([]),
  referenceVideoUrls: z.array(z.string()).max(3).default([]),
  referenceDurationSec:z.number().positive().max(120).optional(),
  videoMode:z.enum(["universal","extend","edit"]).default("universal"),
  canvasSessionId:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/).optional(),
  audioEngine:z.enum(["seed","minimax"]).default("seed"),
  imageOutputFormat:z.enum(["jpeg","png","gif","svg"]).optional(),
  imageComplexity:z.enum(["low","medium","high"]).optional(),
  referenceImageCount: z.number().int().nonnegative().default(0),
});
export type BillingQuoteRequest = z.infer<typeof BillingQuoteRequestSchema>;

export const BillingQuoteResponseSchema = z.object({
  quoteId: z.string().min(1),
  providerResolved: z.enum(["local-openai", "neowow"]),
  pricingSource: z.enum([
    "local_zero_pool",
    "neowow_live_dry_run",
    "catalog_fallback",
  ]),
  modelId: z.string(),
  modelDisplayName: z.string(),
  kind: ModelKindSchema,
  aspectRatio: z.string().default("9:16"),
  resolution: z.string(),
  durationSec: z.number().optional(),
  referenceSummary: z.string().default("无参考图"),
  estimatedPoints: z.number().int().nonnegative(),
  currentBalancePoints: z.number().int().nonnegative(),
  upstreamAccountPoints: z.number().int().nonnegative().optional(),
  sufficientBalance: z.boolean(),
  breakdown: z.string().optional(),
  warnings: z.array(z.string()),
  expiresAtIso: z.string(),
});
export type BillingQuoteResponse = z.infer<typeof BillingQuoteResponseSchema>;

export const BillingHoldRequestSchema = z.object({
  quoteId: z.string().min(1),
  accountId: z.string().min(1),
  userConfirmed: z.literal(true),
  idempotencyKey: z.string().min(4),
});
export type BillingHoldRequest = z.infer<typeof BillingHoldRequestSchema>;

export const BillingSettleRequestSchema = z.object({
  holdId: z.string().min(1),
  outcome: z.enum(["settled", "refunded"]),
  upstreamTaskId: z.string().optional(),
  reason: z.string().optional(),
});
export type BillingSettleRequest = z.infer<typeof BillingSettleRequestSchema>;

export const ScriptDirectionSchema = z.object({
  requirements:z.string().max(3000).optional(),
  locale:z.enum(["zh","en"]).optional(),
  referenceStructure: z
    .array(
      z.object({
        durationSec: z.number().positive().max(300),
        narration: z.string().max(4000),
      }),
    )
    .max(100)
    .optional(),
  presenter: PresenterSchema.optional(),
  videoMode: z.enum(["product", "mixed", "scenario", "presenter"]).optional(),
  category: z.string().max(50).optional(),
  style: z.string().max(50).optional(),
  hook: z.string().max(50).optional(),
  audience: z.string().max(200).optional(),
  priceRange: z.string().max(100).optional(),
  platform: z.string().max(50).optional(),
});
export type ScriptDirection = z.infer<typeof ScriptDirectionSchema>;

const ScriptLineSchema = z.object({
  description:z.string().max(2000).optional(),
  headline: z.string().min(1),
  narration: z.string().min(1),
});
export const GeneratedScriptSchema = z.object({
  goldenHook: ScriptLineSchema,
  closingCta: ScriptLineSchema,
  shots: z
    .array(
      ScriptLineSchema.extend({
        key: z.string(),
        badgeText: z.string().default(""),
        stockQuery: z.string().max(160).optional(),
        durationSec: z.number().min(0.5).max(60),
        voice: VoiceIdSchema.optional(),
        speaker: z.string().max(80).optional(),
      }),
    )
    .min(1)
    .max(100),
});
export type GeneratedScript = z.infer<typeof GeneratedScriptSchema>;

export const PublishMaterialSchema = z.object({
  titles:z.array(z.string().max(300)).max(3).optional(),
  caption:z.string().max(2000).optional(),
  commentKit:z.object({pinned:z.string().max(1000),objections:z.array(z.object({q:z.string().max(500),a:z.string().max(1000)})).max(3),notice:z.string().max(1000)}).optional(),
  title: z.string().max(300),
  hashtags: z.array(z.string().max(100)).max(20),
  coverText: z.string().max(200),
  interactionGuide: z.string().max(1000),
  description: z.string().max(6000),
});
export type PublishMaterial = z.infer<typeof PublishMaterialSchema>;

export const ScriptGenerateRequestSchema = z.object({
  direction: ScriptDirectionSchema.optional(),
  accountId: z.string().default("acc_demo_001"),
  scenario: ScenarioTypeSchema,
  modelId: z.string().default("gpt-6-mini"),
  productOrTopicName: z.string().min(1),
  coreFacts: z.array(z.string()).default([]),
  targetDurationSec: z.number().positive().default(18),
});
export type ScriptGenerateRequest = z.infer<typeof ScriptGenerateRequestSchema>;

export const ImageGenerateRequestSchema = z.object({
  returnImageData: z.boolean().optional(),
  accountId: z.string().default("acc_demo_001"),
  provider: UpstreamProviderIdSchema.default("local-openai"),
  modelId: z.string().default("gpt-image-2.6"),
  prompt: z.string().min(1),
  size: z.enum(["1024x1024", "1024x1536", "1536x1024"]).default("1024x1536"),
  transparentBackground: z.boolean().default(false),
});
export type ImageGenerateRequest = z.infer<typeof ImageGenerateRequestSchema>;

export const ConfirmedJobDispatchRequestSchema = z.object({
  accountId: z.string().min(1),
  quoteId: z.string().min(1),
  userConfirmed: z.literal(true),
  confirmedPoints: z.number().int().nonnegative(),
  idempotencyKey: z.string().min(4),
});
export type ConfirmedJobDispatchRequest = z.infer<
  typeof ConfirmedJobDispatchRequestSchema
>;

export const DeviceActivationRequestSchema = z.object({
  licenseKey: z.string().min(8),
  deviceFingerprint: z.string().min(6),
  osPlatform: z.string().default("win32"),
  appVersion: z.string().default("0.1.0"),
});
export type DeviceActivationRequest = z.infer<
  typeof DeviceActivationRequestSchema
>;

export const MetricEntrySchema = z.object({
  style:z.string().max(120).optional(),
  category:z.string().max(120).optional(),
  hookId:z.string().max(120).optional(),
  note:z.string().max(500).optional(),
  createdAt:z.string().optional(),
  publishedAt:z.string().optional(),
  projectId: z.string().min(1),
  platform: z.enum([
    "抖音",
    "快手",
    "小红书",
    "视频号",
    "TikTok",
    "Reels",
    "Shorts",
  ]),
  date: z
    .string()
    .regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
    .refine((value) => {
      const parsed = new Date(value + "T00:00:00Z");
      return (
        Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === value
      );
    }, "日期无效"),
  currency: z.enum(["CNY", "USD"]).default("CNY"),
  views: z.number().int().nonnegative(),
  clicks: z.number().int().nonnegative(),
  likes: z.number().int().nonnegative(),
  comments: z.number().int().nonnegative(),
  shares: z.number().int().nonnegative(),
  saves: z.number().int().nonnegative(),
  orders: z.number().int().nonnegative(),
  revenue: z.number().nonnegative(),
  cost: z.number().nonnegative(),
});
export type MetricEntry = z.infer<typeof MetricEntrySchema>;
