#!/usr/bin/env node
import {configureNetworkProxy} from "./network-proxy.js";
configureNetworkProxy();
import {applyBundledRuntime} from "./bundled-runtime.js";
applyBundledRuntime();
import {AGENT_COMPAT_TOOLS,invokeAgentCompatibility} from "./agent-compat.js";
import { readProjectRecord } from "./project-deliveries.js";
import { callStudioApi } from "./api-call.js";
import { createNativeFeel } from "./native-feel.js";
import { searchLocalLibrary } from "./local-library.js";
import { createProductionAsset } from "./production-assets.js";
import { exportLocalVideo } from "./render-local.js";
import { exportPlatformCopy } from "./export-platform.js";
import { createDeliveryAsset } from "./delivery-assets.js";
import { previewLocalMedia } from "./media-preview.js";
import { StockMediaService } from "./stock-media.js";
import { transcribeLocalMedia } from "./transcribe-local.js";
import { analyzeLocalMedia, editLocalMedia } from "./media-edit.js";
import { analyzeReference } from "./reference-analyze.js";
import { synthesizeFreeSpeech } from "./free-speech.js";
import { qualityCheck, repairDelivery } from "./quality-check.js";
import { StudioRecordStore } from "./project-store.js";
let records: StudioRecordStore | undefined;
const recordStore = () => (records ??= new StudioRecordStore());
const stock = new StockMediaService();
const mediaTools: Record<string, (input: unknown) => Promise<unknown>> = {
  platform_api: callStudioApi,
  platform_native_feel: createNativeFeel,
  platform_local_library: searchLocalLibrary,
  platform_production_asset: createProductionAsset,
  platform_project_get: async (input) =>
    readProjectRecord(recordStore(), input),
  platform_project_list: async (input) => recordStore().list(input),
  platform_project_write: async (input) => recordStore().write(input),
  platform_project_remove: async (input) => recordStore().remove(input),
  platform_transcribe_media: transcribeLocalMedia,
  platform_analyze_media: analyzeLocalMedia,
  platform_edit_media: editLocalMedia,
  platform_analyze_reference: analyzeReference,
  platform_free_speech: synthesizeFreeSpeech,
  platform_quality_check: qualityCheck,
  platform_repair_delivery: repairDelivery,
  platform_stock_fill: (input) => stock.fillTimeline(input),
  platform_render_mp4: exportLocalVideo,
  platform_export_platform: exportPlatformCopy,
  platform_delivery_asset: createDeliveryAsset,
  platform_preview_local_media: previewLocalMedia,
  platform_stock_search: (input) => stock.search(input),
  platform_stock_download: (input) => stock.download(input),
};
import readline from "node:readline";
import { PLATFORM_TOOLS } from "./index.js";

/**
 * Zero-dependency JSON-RPC 2.0 stdio MCP Server for external AI Agents (Claude / Cursor / Antigravity)
 */
const MCP_TOOLS = [
  ...AGENT_COMPAT_TOOLS,
  ...Object.keys(mediaTools).map((name) => ({
    name,
    description: {
      platform_api:
        "Call a supported local studio API using path, method and an optional JSON body.",
      platform_native_feel:
        "Create a new video copy with controlled handheld motion, grain, vignette or bloom.",
      platform_local_library:
        "Register or search explicitly selected local media directories in a specific lane.",
      platform_production_asset:
        "Create a storyboard grid or film, carousel video, shop QR or end card.",
      platform_project_get:
        "Read the same saved project or library record used by the desktop workbench.",
      platform_project_list: "List saved records by lane and key prefix.",
      platform_project_write:
        "Atomically save projects or library records with optional version checks.",
      platform_project_remove: "Delete an explicitly named saved record.",
      platform_transcribe_media:
        "Transcribe explicitly selected local audio/video into timed captions.",
      platform_analyze_media: "Inspect local video/audio streams and duration.",
      platform_edit_media:
        "Trim, concatenate, change speed or mute explicitly selected local video.",
      platform_analyze_reference:
        "Analyze cuts and narration from a reference video file or URL.",
      platform_free_speech:
        "Generate free Edge TTS speech with a selected voice and word boundaries.",
      platform_quality_check:
        "Decode and inspect a local studio delivery and measure loudness.",
      platform_repair_delivery:
        "Create an H264/AAC normalized copy of a studio delivery.",
      platform_stock_fill:
        "Match free stock images to topic shots while preserving product originals.",
      platform_render_mp4:
        "Render a local TimelineSpec to MP4 and editable Jianying ZIP.",
      platform_export_platform:
        "Export a new ratio/framing copy from a studio delivery.",
      platform_delivery_asset:
        "Generate a cover, contact sheet or GIF from a studio delivery.",
      platform_preview_local_media:
        "Preview an explicitly selected local image or video.",
      platform_stock_search:
        "Search seven stock providers by query, provider and type.",
      platform_stock_download:
        "Download a licensed stock result by its search result id.",
    }[name],
    inputSchema: { type: "object", additionalProperties: true },
  })),

  {
    name: "platform_plan_topic_video",
    description:
      "Engine A (AI Topic): Audit numeric fact grounding and compile structured explainer timeline.",
    inputSchema: { type: "object", additionalProperties: true },
  },
  {
    name: "platform_plan_commerce_multi_spec",
    description:
      "Engine B (E-Commerce): Scan Ad-Law compliance & SKU numeric locks, and output 1:1, 3:4, and 9:16 timelines.",
    inputSchema: { type: "object", additionalProperties: true },
  },
  {
    name: "platform_export_jianying_draft",
    description:
      "Export multi-track editable Jianying Pro draft folder (and optional .zip / local install) from a TimelineSpec.",
    inputSchema: {
      type: "object",
      required: ["timeline", "outputRootDir"],
      properties: {
        timeline: { type: "object" },
        outputRootDir: { type: "string" },
        installToJianying: { type: "boolean" },
        createZipArchive: { type: "boolean" },
      },
    },
  },
];

const rl = readline.createInterface({ input: process.stdin, terminal: false });

function reply(id: unknown, result: unknown) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

function replyError(id: unknown, message: string) {
  process.stdout.write(
    JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message } }) +
      "\n",
  );
}

rl.on("line", async (line) => {
  if (!line.trim()) return;
  let req: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  try {
    if (req.method === "initialize") {
      reply(req.id, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "ai-video-studio-mcp", version: "0.1.0" },
      });
    } else if (req.method === "tools/list") {
      reply(req.id, { tools: MCP_TOOLS });
    } else if (req.method === "tools/call") {
      const name = String(req.params?.name ?? "");
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      let payload: unknown;
      if(AGENT_COMPAT_TOOLS.some(tool=>tool.name===name)){
        payload=await invokeAgentCompatibility(name,args);
      }else if (mediaTools[name]) {
        payload = await mediaTools[name](args);
      } else if (name === "platform_plan_topic_video") {
        payload = PLATFORM_TOOLS.planTopic(args);
      } else if (name === "platform_plan_commerce_multi_spec") {
        payload = PLATFORM_TOOLS.planCommerceMultiSpec(args);
      } else if (name === "platform_export_jianying_draft") {
        payload = PLATFORM_TOOLS.exportDraft(
          args as Parameters<typeof PLATFORM_TOOLS.exportDraft>[0],
        );
      } else {
        throw new Error(`Unknown MCP tool: ${name}`);
      }
      const preview=name==="clipforge_export_platform"&&args.preview===true?(payload as any)?.preview:undefined;
      if(typeof preview==="string"&&preview.startsWith("data:image/jpeg;base64,")){
        const {preview:_preview,image:_image,...metadata}=payload as any;
        reply(req.id,{content:[{type:"image",mimeType:"image/jpeg",data:preview.slice("data:image/jpeg;base64,".length)},{type:"text",text:JSON.stringify(metadata,null,2)}]});
      }else reply(req.id, {content:[{type:"text",text:JSON.stringify(payload??null,null,2)}]});
    } else if (req.id !== undefined) {
      reply(req.id, {});
    }
  } catch (err) {
    if (req.id !== undefined) {
      replyError(req.id, err instanceof Error ? err.message : String(err));
    }
  }
});

rl.on("close", () => {
  records?.close();
  stock.close();
});
