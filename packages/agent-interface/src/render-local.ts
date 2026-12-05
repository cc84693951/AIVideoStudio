import {withLocalRenderSlot} from "./local-render-gate.js";
import { recordProjectDelivery } from "./project-deliveries.js";
import {registerStudioAttachment, registerStudioOutput } from "./output-registry.js";
import { studioStateRoot, studioExportRoot } from "./studio-paths.js";
import { subtitleSrt } from "./delivery-assets.js";
import { selectStockBackgroundMusic } from "./stock-background-music.js";
import {
  mkdtemp,
  mkdir,
  rename,
  rm,
  readFile,
  copyFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { TimelineSpecSchema } from "@platform/contracts";
import { exportEditableJianyingDraft } from "@platform/core-jianying";
import { renderTimelineMp4 } from "../../core-renderer/src/timeline-mp4.js";

async function stageImage(value: unknown, name: string, work: string) {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("图片格式无效");
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    value,
  );
  if (!match) throw new Error("请选择 PNG、JPEG 或 WebP 图片");
  const file = path.join(work, name + "." + match[1]);
  await writeFile(file, Buffer.from(match[2], "base64"));
  return file;
}

async function sourceCredits(files: (string | undefined)[]) {
  const root = path.resolve(studioStateRoot(), "stock");
  const credits: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    if (!file) continue;
    const relative = path.relative(root, path.resolve(file));
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
    const metadata = path.join(path.dirname(file), "attribution.json");
    if (seen.has(metadata)) continue;
    try {
      const record = JSON.parse(await readFile(metadata, "utf8"));
      credits.push(record);
      seen.add(metadata);
    } catch {
      /* User-selected local assets may have no stock attribution record. */
    }
  }
  return credits;
}

export async function exportLocalVideo(raw:unknown){return withLocalRenderSlot(()=>renderLocalVideo(raw));}
async function renderLocalVideo(raw: unknown) {
  if (typeof raw !== "object" || !raw) throw new Error("导出请求缺少时间轴");
  const body = raw as {
    timeline?: unknown;
    outputRootDir?: unknown;
    foreground?: unknown;
    background?: unknown;
    stockBgm?: boolean;
  };
  const input = TimelineSpecSchema.parse(body.timeline);
  if (
    input.totalDurationSec > 300 ||
    input.shots.length > 100 ||
    input.fps > 60
  ) {
    throw new Error("单次导出支持最长 300 秒、最多 100 镜和 60 fps");
  }

  const inputPath = (file?: string) => {
    if (!file) return undefined;
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(file) || /^[/\\]{2}/.test(file)) {
      throw new Error("渲染素材必须是本机文件");
    }
    return path.resolve(file);
  };
  const timeline = {
    ...input,
    brand: input.brand
      ? { ...input.brand, logoPath: inputPath(input.brand.logoPath) }
      : undefined,
    productCard:input.productCard?{...input.productCard,imagePath:inputPath(input.productCard.imagePath)}:undefined,
    voiceStemPath: inputPath(input.voiceStemPath),
    bgmFilePath: inputPath(input.bgmFilePath),
    sfxStemPath: inputPath(input.sfxStemPath),
    plateVideoPath: inputPath(input.plateVideoPath),
    shots: input.shots.map((shot) => ({
      ...shot,
      visualAssetPath: inputPath(shot.visualAssetPath),
    })),
  };

  const outputRoot = path.resolve(
    typeof body.outputRootDir === "string" && body.outputRootDir
      ? body.outputRootDir
      : studioExportRoot(),
  );
  await mkdir(outputRoot, { recursive: true });
  const outputDir = await mkdtemp(
    path.join(outputRoot, timeline.scenario + "-"),
  );
  const work = path.join(outputDir, "work");
  await mkdir(work);
  try {
    const music = body.stockBgm === false ? undefined : await selectStockBackgroundMusic(timeline);
    if (music?.file) timeline.bgmFilePath = music.file;
    const [foreground, background] = await Promise.all([
      stageImage(body.foreground, "foreground", work),
      stageImage(body.background, "background", work),
    ]);
    const filename = "video-" + timeline.aspectRatio.replace(":", "x") + ".mp4";
    const temporaryMp4 = path.join(work, filename);
    const rendered = await renderTimelineMp4(timeline, work, temporaryMp4, {
      foreground,
      background,
    });
    const credits = await sourceCredits([
      ...timeline.shots.map((shot) => shot.visualAssetPath),
      timeline.bgmFilePath,
    ]);
    const audioStems:any[]=[];
    if(timeline.exportAudioStems){
      for(const [role,source] of [["voice",rendered.timeline.voiceStemPath],["bgm",rendered.timeline.bgmFilePath],["source",rendered.timeline.sourceAudioStemPath],["sfx",rendered.timeline.sfxStemPath]] as const){
        if(!source)continue;const file=path.join(outputDir,role+".wav");await copyFile(source,file);registerStudioAttachment(file,outputDir);
        audioStems.push({role,startSec:0,endSec:rendered.timeline.totalDurationSec,url:"/api/output/"+encodeURIComponent(file)});
      }
    }
    const draft = exportEditableJianyingDraft({
      sourceCredits: credits,
      timeline: rendered.timeline,
      outputRootDir: outputDir,
      draftName: "studio-draft",
      createZipArchive: true,
    });
    const mp4Path = path.join(outputDir, filename);
    await rename(temporaryMp4, mp4Path);
    const subtitlePath = path.join(outputDir, "subtitles.srt");
    await writeFile(
      subtitlePath,
      subtitleSrt(rendered.timeline.captions),
      "utf8",
    );
    await writeFile(
      path.join(outputDir, "timeline.json"),
      JSON.stringify(
        {
          ...rendered.timeline,
          backgroundMusic: music,
          exportAudioStems:undefined,
          audioStems:timeline.exportAudioStems?audioStems:undefined,
          audioTracks:([
            ["A1","voice",rendered.timeline.voiceStemPath,1],
            ["A2","source",rendered.timeline.sourceAudioStemPath,rendered.timeline.sourceAudioVolume],
            ["A3","bgm",rendered.timeline.bgmFilePath,rendered.timeline.bgmVolume],
            ["A4","sfx",rendered.timeline.sfxStemPath,.9],
          ] as const).filter(([, ,file])=>file).map(([track,role,file,volume])=>({track,role,source:path.basename(file!),startSec:0,endSec:rendered.timeline.totalDurationSec,volume})),
          voiceStemPath: undefined,
          voiceBinding: undefined,
          bgmFilePath: undefined,
          sfxStemPath: undefined,
          sourceAudioStemPath: undefined,
          plateVideoPath: undefined,
        },
        null,
        2,
      ),
      "utf8",
    );
    const timelinePath=path.join(outputDir,"timeline.json");registerStudioAttachment(timelinePath,outputDir);registerStudioAttachment(subtitlePath,outputDir);
    if(draft.zipArchivePath)registerStudioAttachment(draft.zipArchivePath,outputDir);
    registerStudioOutput(mp4Path);
    recordProjectDelivery(rendered.timeline, {
      title: rendered.timeline.title,
      mp4Path,
      ...draft,
      zipArchivePath: draft.zipArchivePath ?? "",
    });
    return {
      backgroundMusic: music,
      subtitlePath,timelinePath,timelineUrl:"/api/output/"+encodeURIComponent(timelinePath),audioStems:timeline.exportAudioStems?audioStems:undefined,
      ...draft,
      mp4Path,
      encoderUsed: rendered.encoderUsed,
      totalDurationSec: rendered.timeline.totalDurationSec,
      timedWordCount: rendered.timeline.captions.reduce(
        (sum, cue) => sum + cue.words.length,
        0,
      ),
    };
  } finally {
    // Work is a fixed child of the directory just created by mkdtemp.
    await rm(work, { recursive: true, force: true });
  }
}
