import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  resolveCanvasSize,
  secondsToUs,
  type TimelineSpec,
} from "@platform/contracts";

/**
 * Clean-Room Jianying Pro / CapCut Draft Exporter & Validator
 *
 * - Builds deterministic multi-track editable Jianying drafts (`draft_content.json` + `draft_meta_info.json` + `Resources/`)
 *   in Node/TypeScript, with the bundled Python standard library for ZIP packaging.
 * - Pairs with MIT-licensed `capcut-cli` (`lintDraft` / CLI `--jianying`) for version-safe diagnostics
 * - Supports direct installation into `%LOCALAPPDATA%\JianyingPro\User Data\Projects\com.lveditor.draft`
 *   AND `.zip` packaging for portable customer download
 */

export function resolveDefaultJianyingDraftRoot(): string {
  if (process.env.STUDIO_JIANYING_DRAFT_ROOT) return path.resolve(process.env.STUDIO_JIANYING_DRAFT_ROOT);
  if (process.platform === "darwin") {
    const candidates = ["JianyingPro", "CapCut"].map(name => path.join(os.homedir(), "Movies", name, "User Data", "Projects", "com.lveditor.draft"));
    return candidates.find(candidate => fs.existsSync(candidate)) ?? candidates[0];
  }
  const localAppData =
    process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
  return path.join(
    localAppData,
    "JianyingPro",
    "User Data",
    "Projects",
    "com.lveditor.draft"
  );
}

export interface ExportDraftOptions {
  timeline: TimelineSpec;
  outputRootDir: string;
  draftName?: string;
  installToJianying?: boolean;
  createZipArchive?: boolean;
  sourceCredits?: Record<string,unknown>[];
}

export interface ExportDraftResult {
  draftName: string;
  draftDir: string;
  installedDir?: string;
  zipArchivePath?: string;
  trackCount: number;
  editableTextSegmentCount: number;
  totalDurationUs: number;
}

function makeTextMaterial(id: string, text: string, fontSize: number, colorRgb: [number, number, number], bold: boolean) {
  const contentPayload = JSON.stringify({
    styles: [
      {
        fill: {
          content: {
            render_type: "solid",
            solid: { color: colorRgb },
          },
        },
        range: [0, text.length],
        size: fontSize,
        bold,
      },
    ],
    text,
  });

  return {
    id,
    type: "text",
    add_type: 0,
    alignment: 1,
    content: contentPayload,
    font_size: fontSize,
    text_color: `#${colorRgb
      .map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, "0"))
      .join("")}`,
  };
}

export function exportEditableJianyingDraft(opts: ExportDraftOptions): ExportDraftResult {
  const { timeline } = opts;
  const draftName = (opts.draftName ?? `${timeline.projectId}_${timeline.variantId}_${timeline.aspectRatio.replace(":", "x")}`)
    .replace(/[<>:"/\\|?*]/g, "_");

  const draftDir = path.resolve(opts.outputRootDir, draftName);
  const resourcesDir = path.join(draftDir, "Resources");
  fs.mkdirSync(resourcesDir, { recursive: true });

  const { width, height } = resolveCanvasSize(timeline.aspectRatio);
  const fps = timeline.fps;
  const totalDurationUs = secondsToUs(timeline.totalDurationSec, fps);

  const videoMaterials: Array<Record<string, unknown>> = [];
  const audioMaterials: Array<Record<string, unknown>> = [];
  const importedMedia: Array<Record<string, unknown>> = [];
  const textMaterials: Array<Record<string, unknown>> = [];
  const speeds: Array<Record<string, unknown>> = [];
  const tracks: Array<Record<string, unknown>> = [];

  const stageAssetIfPresent = (srcPath: string | undefined, targetName: string): string => {
    if (!srcPath) return path.join(resourcesDir, targetName);
    const resolved = path.resolve(srcPath);
    const staged = path.join(resourcesDir, targetName);
    if (fs.existsSync(resolved)) {
      fs.copyFileSync(resolved, staged);
      return staged;
    }
    return resolved;
  };

  function registerMedia(file: string, name: string, type: "video" | "music", w = 0, h = 0) {
    if (!fs.existsSync(file)) return undefined;
    const id = randomUUID();
    importedMedia.push({
      id, type: 0, metetype: type, file_Path: file, extra_info: name, width: w, height: h,
      duration: totalDurationUs, create_time: -1, import_time: -1, import_time_ms: -1, enter_from: 0,
      item_source: 1, md5: "", ai_group_type: "", material_color_tag: "",
      roughcut_time_range: { start: -1, duration: -1 }, sub_time_range: { start: -1, duration: -1 },
    });
    return id;
  }

  // 1. Main Video Plate Track (segmented at shot boundaries so editors can trim/replace individual shots!)
  const videoSegments: Array<Record<string, unknown>> = [];
  const platePath = stageAssetIfPresent(timeline.plateVideoPath, "plate.mp4");
  const mainVideoMatId = randomUUID();
  videoMaterials.push({
    id: mainVideoMatId,
    type: "video",
    path: platePath,
    material_name: "plate.mp4",
    local_material_id: registerMedia(platePath, "plate.mp4", "video", width, height),
    width,
    height,
    duration: totalDurationUs,
  });

  for (const shot of timeline.shots) {
    const startUs = secondsToUs(shot.startSec, fps);
    const durUs = secondsToUs(shot.durationSec, fps);
    const speedId = randomUUID();
    speeds.push({ id: speedId, speed: 1.0, type: "speed" });
    videoSegments.push({
      id: randomUUID(),
      material_id: mainVideoMatId,
      extra_material_refs: [speedId],
      source_timerange: { start: startUs, duration: durUs },
      target_timerange: { start: startUs, duration: durUs },
      volume: 0,
      clip: {
        alpha: 1.0,
        flip: { horizontal: false, vertical: false },
        rotation: 0,
        scale: { x: 1.0, y: 1.0 },
        transform: { x: 0, y: 0 },
      },
    });
  }
  tracks.push({ id: randomUUID(), type: "video", name: "分镜底片", attribute: 0, flag: 0, segments: videoSegments });

  // 2. Independent Audio Stems (Voice, BGM, SFX)
  const audioDefinitions: Array<{ name: string; src?: string; file: string; vol: number }> = [
    { name: "口播人声", src: timeline.voiceStemPath, file: "voice.wav", vol: 1.0 },
    { name: "素材原声", src: timeline.sourceAudioStemPath, file: "source-audio.wav", vol: timeline.sourceAudioVolume ?? 0 },
    { name: "BGM_配乐", src: timeline.bgmFilePath, file: "bgm.mp3", vol: timeline.bgmVolume },
    { name: "SFX_音效", src: timeline.sfxStemPath, file: "sfx.wav", vol: 0.9 },
  ];

  for (const stem of audioDefinitions) {
    if (!stem.src || stem.vol === 0) continue;
    const matId = randomUUID();
    const speedId = randomUUID();
    const ext = path.extname(stem.src);
    const target = path.parse(stem.file).name + (ext || path.extname(stem.file));
    const stagedPath = stageAssetIfPresent(stem.src, target);
    audioMaterials.push({
      id: matId,
      type: "extract_music",
      path: stagedPath,
      name: stem.name,
      local_material_id: registerMedia(stagedPath, stem.name, "music"),
      duration: totalDurationUs,
    });
    speeds.push({ id: speedId, speed: 1.0, type: "speed" });
    tracks.push({
      id: randomUUID(),
      type: "audio",
      name: stem.name,
      attribute: 0,
      flag: 0,
      segments: [
        {
          id: randomUUID(),
          material_id: matId,
          extra_material_refs: [speedId],
          source_timerange: { start: 0, duration: totalDurationUs },
          target_timerange: { start: 0, duration: totalDurationUs },
          volume: stem.vol,
        },
      ],
    });
  }

  // 3. Editable Headline Track from Shots
  let editableTextSegmentCount = 0;
  const headlineSegments: Array<Record<string, unknown>> = [];
  for (const shot of timeline.shots) {
    if (!shot.headline.trim()) continue;
    const matId = randomUUID();
    textMaterials.push(makeTextMaterial(matId, shot.headline, 9, [1, 0.96, 0.85], true));
    const startUs = secondsToUs(shot.startSec, fps);
    const durUs = secondsToUs(shot.durationSec, fps);
    headlineSegments.push({
      id: randomUUID(),
      material_id: matId,
      target_timerange: { start: startUs, duration: durUs },
      clip: {
        alpha: 1,
        rotation: 0,
        scale: { x: 1, y: 1 },
        transform: { x: 0, y: 0.76 },
      },
    });
    editableTextSegmentCount++;
  }
  tracks.push({ id: randomUUID(), type: "text", name: "主标题钩子", attribute: 0, flag: 0, segments: headlineSegments });

  // 4. Custom Named Text Overlay Tracks (Price / Promo / Badges / Disclaimers)
  const groupedOverlays = new Map<string, typeof timeline.overlays>();
  for (const ov of timeline.overlays) {
    const arr = groupedOverlays.get(ov.trackName) ?? [];
    arr.push(ov);
    groupedOverlays.set(ov.trackName, arr);
  }
  for (const [trackName, items] of groupedOverlays.entries()) {
    const segs = items.map((item) => {
      const matId = randomUUID();
      textMaterials.push(makeTextMaterial(matId, item.text, item.fontSize, item.colorRgb, item.bold));
      editableTextSegmentCount++;
      const startUs = secondsToUs(item.startSec, fps);
      const durUs = Math.max(1, secondsToUs(item.endSec - item.startSec, fps));
      return {
        id: randomUUID(),
        material_id: matId,
        target_timerange: { start: startUs, duration: durUs },
        clip: {
          alpha: 1,
          rotation: 0,
          scale: { x: 1, y: 1 },
          transform: { x: item.normX, y: item.normY },
        },
      };
    });
    tracks.push({ id: randomUUID(), type: "text", name: trackName, attribute: 0, flag: 0, segments: segs });
  }

  // 5. Narration Subtitle Track
  const captionSegments = timeline.captions.map((cue) => {
    const matId = randomUUID();
    textMaterials.push(makeTextMaterial(matId, cue.text, 7.5, [1, 1, 1], true));
    editableTextSegmentCount++;
    const startUs = secondsToUs(cue.startSec, fps);
    const durUs = Math.max(1, secondsToUs(cue.endSec - cue.startSec, fps));
    return {
      id: randomUUID(),
      material_id: matId,
      target_timerange: { start: startUs, duration: durUs },
      clip: {
        alpha: 1,
        rotation: 0,
        scale: { x: 1, y: 1 },
        transform: { x: 0, y: -0.82 },
      },
    };
  });
  tracks.push({ id: randomUUID(), type: "text", name: "旁白字幕", attribute: 0, flag: 0, segments: captionSegments });

  if(opts.sourceCredits?.length) {
    fs.writeFileSync(path.join(draftDir,"素材来源.json"),JSON.stringify(opts.sourceCredits,null,2),"utf8");
  }

  const nowUs = Date.now() * 1000;
  const draftId = randomUUID().toUpperCase();
  const draftContent = {
    id: draftId,
    name: draftName,
    duration: totalDurationUs,
    fps,
    canvas_config: {
      width,
      height,
      ratio: timeline.aspectRatio,
    },
    platform: { os: process.platform === "darwin" ? "mac" : "windows", app_id: 3704 },
    materials: {
      videos: videoMaterials,
      audios: audioMaterials,
      texts: textMaterials,
      speeds,
      canvases: [],
      effects: [],
      stickers: [],
      transitions: [],
    },
    tracks,
  };

  const draftMetaInfo = {
    draft_id: draftId,
    draft_name: draftName,
    draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: type === 0 ? importedMedia : [] })),
    draft_fold_path: draftDir.replace(/\\/g, "/"),
    draft_root_path: path.resolve(opts.outputRootDir).replace(/\\/g, "/"),
    tm_draft_create: nowUs,
    tm_draft_modified: nowUs,
    tm_duration: totalDurationUs,
  };

  fs.writeFileSync(path.join(draftDir, "draft_content.json"), JSON.stringify(draftContent, null, 2), "utf8");
  fs.writeFileSync(path.join(draftDir, "draft_meta_info.json"), JSON.stringify(draftMetaInfo, null, 2), "utf8");

  let installedDir: string | undefined;
  if (opts.installToJianying) {
    const jyRoot = resolveDefaultJianyingDraftRoot();
    if (fs.existsSync(jyRoot)) {
      installedDir = path.join(jyRoot, draftName);
      fs.cpSync(draftDir, installedDir, { recursive: true, force: true });
    }
  }

  let zipArchivePath: string | undefined;
  if (opts.createZipArchive) {
    zipArchivePath = path.resolve(opts.outputRootDir, `${draftName}.zip`);
    if (fs.existsSync(zipArchivePath)) fs.unlinkSync(zipArchivePath);
    const python = process.env.STUDIO_MEDIA_PYTHON ?? process.env.STUDIO_ASR_PYTHON ?? (process.platform === "win32" ? "python" : "python3");
    execFileSync(python, ["-X", "utf8", "-c", "import pathlib,sys,zipfile; root=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [z.write(p,p.relative_to(root.parent).as_posix()) for p in sorted(root.rglob('*')) if p.is_file()]; z.close()", draftDir, zipArchivePath], {windowsHide:true, timeout:120000});
  }

  return {
    draftName,
    draftDir,
    installedDir,
    zipArchivePath,
    trackCount: tracks.length,
    editableTextSegmentCount,
    totalDurationUs,
  };
}
