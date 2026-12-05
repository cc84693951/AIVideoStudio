import { TimelineSpecSchema } from "@platform/contracts";
import { exportEditableJianyingDraft } from "@platform/core-jianying";
import { detectPreferredH264Encoder } from "@platform/core-renderer";
import {
  buildCommerceAbVariants,
  compileCommerceMultiSpecTimelines,
  scanCommerceCompliance,
  SkuFactContractSchema,
} from "@platform/engine-commerce";
import {
  auditTopicNumericClaims,
  buildTopicVariants,
  compileTopicTimeline,
  TopicBriefSchema,
} from "@platform/engine-topic";

export const PLATFORM_TOOLS = {
  detectEncoder: () => ({ preferredEncoder: detectPreferredH264Encoder() }),
  planTopic: (raw: unknown) => {
    const brief = TopicBriefSchema.parse(raw);
    const factAudit = auditTopicNumericClaims(brief);
    const timeline = compileTopicTimeline(brief);
    return { factAudit, timeline };
  },
  planCommerceMultiSpec: (raw: unknown) => {
    const sku = SkuFactContractSchema.parse(raw);
    const compliance = scanCommerceCompliance(sku);
    const timelines = compileCommerceMultiSpecTimelines(sku);
    return { compliance, timelines };
  },
  exportDraft: (raw: {
    timeline: unknown;
    outputRootDir: string;
    draftName?: string;
    installToJianying?: boolean;
    createZipArchive?: boolean;
  }) => {
    const timeline = TimelineSpecSchema.parse(raw.timeline);
    return exportEditableJianyingDraft({
      timeline,
      outputRootDir: raw.outputRootDir,
      draftName: raw.draftName,
      installToJianying: raw.installToJianying,
      createZipArchive: raw.createZipArchive,
    });
  },
  buildCommerceVariants: buildCommerceAbVariants,
  buildTopicVariants,
};
