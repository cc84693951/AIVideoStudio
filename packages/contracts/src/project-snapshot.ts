import { z } from "zod";
import {
  TimelineSpecSchema,
  CaptionCueSchema,
  BrandSettingsSchema,
  RenderStyleSchema,
  ScriptDirectionSchema,
  PublishMaterialSchema,
  ShotSpecSchema,
  VoiceBindingSchema,
} from "./core-contracts.js";
import {
  SkuFactContractSchema,
  TopicBriefSchema,
} from "./business-contracts.js";

const pictureSchema = z.object({
  name: z.string(),
  url: z
    .string()
    .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
});
export const ProjectSnapshotSchema = z.object({
  timelineOverride: TimelineSpecSchema.optional(),
  scriptReview: z.record(z.unknown()).optional(),
  targetDurationSec: z.number().positive().max(300).optional(),
  pipeline: z
    .object({
      stage: z.enum(["script", "assets", "queued"]),
      requestId: z.string().uuid(),
    })
    .optional(),
  sku: SkuFactContractSchema.optional(),
  topic: TopicBriefSchema.optional(),
  publish: z.record(PublishMaterialSchema).optional(),
  captions: z.array(CaptionCueSchema).optional(),
  brand: BrandSettingsSchema.optional(),
  direction: ScriptDirectionSchema.optional(),
  style: RenderStyleSchema.optional(),
  aspect: z.enum(["1:1", "9:16", "3:4","16:9"]),
  variant: z.number().int().min(-1).max(3),
  edits: z.record(
    ShotSpecSchema.pick({
      badgeText: true,
      stockQuery: true,
      description:true,
      headline: true,
      narration: true,
      durationSec: true,
      motionPreset: true,
      visualAssetPath: true,
      visualFit:true,
      camera: true,
      voice: true,
      voiceRate:true,
      speaker: true,
    })
      .partial()
      .extend({ narration: z.string().optional() }),
  ),
  foreground: pictureSchema.optional(),
  background: pictureSchema.optional(),
  stems: z.object({
    voiceStemPath: z.string().optional(),
    voiceBinding: VoiceBindingSchema.optional(),
    bgmFilePath: z.string().optional(),
    sfxStemPath: z.string().optional(),
    plateVideoPath: z.string().optional(),
  }),
  volume: z.number().min(0).max(1),
  deliveries: z.array(
    z.object({
      title: z.string(),
      mp4Path: z.string(),
      zipArchivePath: z.string(),
    }),
  ),
}).superRefine((value,context)=>{
  if(value.sku&&value.aspect==="16:9")context.addIssue({code:z.ZodIssueCode.custom,path:["aspect"],message:"商品视频支持1:1、3:4和9:16"});
});
export type ProjectSnapshot = z.infer<typeof ProjectSnapshotSchema>;
