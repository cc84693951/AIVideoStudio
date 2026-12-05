#!/usr/bin/env node
import {configureNetworkProxy} from "./network-proxy.js";
configureNetworkProxy();
import {renderMotionElement,motionElementArgs} from "./motion-elements.js";
import {applyBundledRuntime} from "./bundled-runtime.js";
applyBundledRuntime();
import {runCompatibilityCli,COMPATIBILITY_CLI_HELP} from "./agent-cli.js";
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
import fs from "node:fs";
import { PLATFORM_TOOLS } from "./index.js";

const USAGE = `AI Video Studio Platform CLI (Clean-Room Dual-Engine)
Usage:
  npm run cli -- project:get --input <record_location.json>
  npm run cli -- project:list --input <record_prefix.json>
  npm run cli -- project:write --input <record_batch.json>
  npm run cli -- project:remove --input <record_location.json>
  npm run cli -- api --input <api_request.json>
  npm run cli -- delivery:native --input <native_request.json>
  npm run cli -- library:search --input <library_request.json>
  npm run cli -- production:asset --input <production_request.json>
  npm run cli -- media:transcribe --input <transcript_request.json>
  npm run cli -- media:analyze --input <media_request.json>
  npm run cli -- media:edit --input <edit_request.json>
  npm run cli -- reference:analyze --input <reference_request.json>
  npm run cli -- speech:free --input <speech_request.json>
  npm run cli -- delivery:qc --input <qc_request.json>
  npm run cli -- delivery:repair --input <repair_request.json>
  npm run cli -- render:mp4 --input <render_request.json>
  npm run cli -- render:element --kind title|caption --text <text> [--aspect 9:16|16:9|1:1|3:4] [--duration <seconds>] [--out <file.mp4>]
  npm run cli -- platform:export --input <export_request.json>
  npm run cli -- delivery:asset --input <asset_request.json>
  npm run cli -- media:preview --input <preview_request.json>
  npm run cli -- stock:search --input <search_request.json>
  npm run cli -- stock:download --input <result_id.json>
  npm run cli -- stock:fill --input <fill_request.json>
  npm run cli -- encoder:detect
  npm run cli -- topic:plan --input <topic_brief.json>
  npm run cli -- commerce:plan --input <sku_contract.json>
  npm run cli -- draft:export --timeline <timeline.json> --out <dir> [--install] [--zip]
`;

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx >= 0 ? args[idx + 1] : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === "--help" || cmd === "-h") {
    process.stdout.write(USAGE+COMPATIBILITY_CLI_HELP);
    return;
  }

  if(cmd==="--version"){process.stdout.write("0.3.0\n");return;}
  if(await runCompatibilityCli(args))return;
  switch (cmd) {
    case "render:element": {
      process.stdout.write(JSON.stringify(await renderMotionElement(motionElementArgs(args.slice(1)))) + "\n");
      return;
    }
    case "project:get":
    case "project:list":
    case "project:write":
    case "project:remove": {
      const input = getArg(args, "--input");
      if (!input) throw new Error("Missing --input <request.json>");
      const raw = JSON.parse(fs.readFileSync(input, "utf8"));
      const records = new StudioRecordStore();
      try {
        const result =
          cmd === "project:get"
            ? readProjectRecord(records, raw)
            : cmd === "project:list"
              ? records.list(raw)
              : cmd === "project:write"
                ? records.write(raw)
                : records.remove(raw);
        process.stdout.write(JSON.stringify(result ?? null) + "\n");
      } finally {
        records.close();
      }
      return;
    }
    case "api":
    case "delivery:native":
    case "library:search":
    case "production:asset":
    case "media:transcribe":
    case "media:analyze":
    case "media:edit":
    case "reference:analyze":
    case "speech:free":
    case "delivery:qc":
    case "delivery:repair":
    case "render:mp4":
    case "platform:export":
    case "delivery:asset":
    case "media:preview":
    case "stock:search":
    case "stock:download":
    case "stock:fill": {
      const input = getArg(args, "--input");
      if (!input) throw new Error("Missing --input <request.json>");
      const raw = JSON.parse(fs.readFileSync(input, "utf8"));
      const stock = new StockMediaService();
      const handlers = {
        api: callStudioApi,
        "delivery:native": createNativeFeel,
        "library:search": searchLocalLibrary,
        "production:asset": createProductionAsset,
        "media:transcribe": transcribeLocalMedia,
        "media:analyze": analyzeLocalMedia,
        "media:edit": editLocalMedia,
        "reference:analyze": analyzeReference,
        "speech:free": synthesizeFreeSpeech,
        "delivery:qc": qualityCheck,
        "delivery:repair": repairDelivery,
        "render:mp4": exportLocalVideo,
        "platform:export": exportPlatformCopy,
        "delivery:asset": createDeliveryAsset,
        "media:preview": previewLocalMedia,
        "stock:search": (value: unknown) => stock.search(value),
        "stock:download": (value: unknown) => stock.download(value),
        "stock:fill": (value: unknown) => stock.fillTimeline(value),
      };
      try {
        const result = await handlers[cmd](raw);
        process.stdout.write(JSON.stringify(result) + "\n");
      } finally {
        stock.close();
      }
      return;
    }
    case "encoder:detect": {
      process.stdout.write(
        JSON.stringify(PLATFORM_TOOLS.detectEncoder()) + "\n",
      );
      return;
    }
    case "topic:plan": {
      const inputPath = getArg(args, "--input");
      if (!inputPath) throw new Error("Missing --input <topic_brief.json>");
      const raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
      process.stdout.write(
        JSON.stringify(PLATFORM_TOOLS.planTopic(raw)) + "\n",
      );
      return;
    }
    case "commerce:plan": {
      const inputPath = getArg(args, "--input");
      if (!inputPath) throw new Error("Missing --input <sku_contract.json>");
      const raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
      process.stdout.write(
        JSON.stringify(PLATFORM_TOOLS.planCommerceMultiSpec(raw)) + "\n",
      );
      return;
    }
    case "draft:export": {
      const timelinePath = getArg(args, "--timeline");
      const outDir = getArg(args, "--out");
      if (!timelinePath || !outDir)
        throw new Error("Missing --timeline <file> or --out <dir>");
      const timeline = JSON.parse(fs.readFileSync(timelinePath, "utf8"));
      const result = PLATFORM_TOOLS.exportDraft({
        timeline,
        outputRootDir: outDir,
        installToJianying: args.includes("--install"),
        createZipArchive: args.includes("--zip"),
      });
      process.stdout.write(JSON.stringify(result) + "\n");
      return;
    }
    default:
      throw new Error(`Unknown command "${cmd}". Run with --help for usage.`);
  }
}

main().catch((err) => {
  process.stderr.write(
    `[studio-cli] ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
