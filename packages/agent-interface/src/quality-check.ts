import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import { registerStudioOutput } from "./output-registry.js";
import { studioExportRoot } from "./studio-paths.js";
import path from "node:path";
import { mkdtemp, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { studioVideo } from "./delivery-assets.js";

const run = promisify(execFile);
async function metadata(file: string) {
  const result = await run(process.env.FFPROBE_BIN ?? "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,sample_aspect_ratio,pix_fmt,sample_rate,channels",
      "-of",
      "json",
      file,
    ],
    { windowsHide: true },
  );
  return JSON.parse(result.stdout) as {
    format: { duration: string; bit_rate: string };
    streams: {
      codec_type: string;
      codec_name: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      sample_aspect_ratio?: string;
      pix_fmt?: string;
      sample_rate?: string;
      channels?: number;
    }[];
  };
}
export async function qualityCheck(raw: unknown) {
  const { source } = z.object({ source: z.string() }).parse(raw);
  const file = await studioVideo(source);
  const probe = await metadata(file);
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  const audio = probe.streams.find((stream) => stream.codec_type === "audio");
  const warnings: string[] = [];
  if (!video) warnings.push("缺少视频轨");
  if (!audio) warnings.push("缺少音频轨");
  if (video?.codec_name !== "h264") warnings.push("视频编码建议使用 H.264");
  if (video?.pix_fmt !== "yuv420p") warnings.push("像素格式建议使用 yuv420p");
  if (
    video?.sample_aspect_ratio &&
    !["1:1", "N/A"].includes(video.sample_aspect_ratio)
  )
    warnings.push("像素宽高比尚未归一");
  let loudness: Record<string, string> | undefined;
  let blackSegments: { start: number; end: number; duration: number }[] = [];
  let silences: { start: number; end: number; duration: number }[] = [];
  try {
    const decoded = await run(process.env.FFMPEG_BIN ?? "ffmpeg",
      [
        "-v",
        "info",
        "-nostdin",
        "-i",
        file,
        ...(video ? ["-vf", "blackdetect=d=0.3:pix_th=0.10"] : []),
        ...(audio
          ? [
              "-af",
              "silencedetect=noise=-50dB:duration=0.5,loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
            ]
          : []),
        "-f",
        "null",
        "-",
      ],
      { windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024 },
    );
    blackSegments = Array.from(
      decoded.stderr.matchAll(
        /black_start:([0-9.]+) black_end:([0-9.]+) black_duration:([0-9.]+)/g,
      ),
      (m) => ({
        start: Number(m[1]),
        end: Number(m[2]),
        duration: Number(m[3]),
      }),
    );
    let silenceStart = 0;
    for (const match of decoded.stderr.matchAll(
      /silence_start:\s*([0-9.]+)|silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/g,
    )) {
      if (match[1] !== undefined) silenceStart = Number(match[1]);
      else
        silences.push({
          start: silenceStart,
          end: Number(match[2]),
          duration: Number(match[3]),
        });
    }
    if (blackSegments.some((segment) => segment.duration >= 0.5))
      warnings.push("检测到持续黑屏，请检查时间段");
    const totalDuration = Number(probe.format.duration);
    if (
      silences.some((segment) => segment.duration >= 2) ||
      silences.reduce((sum, segment) => sum + segment.duration, 0) >=
        totalDuration * 0.95
    )
      warnings.push("检测到长时间静音，请检查音轨");
    const start = decoded.stderr.lastIndexOf("{");
    const end = decoded.stderr.lastIndexOf("}");
    if (start >= 0 && end > start)
      loudness = JSON.parse(decoded.stderr.slice(start, end + 1));
    if (loudness && Math.abs(Number(loudness.input_i) + 14) > 2)
      warnings.push("综合响度偏离 -14 LUFS 超过 2 LU");
    if (loudness && Number(loudness.input_tp) > -1)
      warnings.push("真峰值高于 -1 dBTP");
  } catch {
    warnings.push("音视频完整解码未通过");
  }
  const report = {
    file,
    passed: warnings.length === 0,
    warnings,
    metadata: probe,
    loudness,
    blackSegments,
    silences,
  };
  const output = await mkdtemp(path.join(path.dirname(file), "qc-"));
  const reportFile = path.join(output, "report.json");
  await writeFile(reportFile, JSON.stringify(report, null, 2));
  return { ...report, reportFile };
}

export async function repairDelivery(raw: unknown) {
  const { source, lane } = z.object({ source: z.string(), lane:z.enum(["commerce","topic"]).optional() }).parse(raw);
  const input = await studioVideo(source);
  const root = path.resolve(studioExportRoot());
  const filename = path.basename(input);
  const directory = await mkdtemp(
    path.join(
      root,
      (lane??(path.relative(root,input).split(path.sep)[0].startsWith("commerce-")?"commerce":"topic"))==="commerce"
        ? "commerce-"
        : "topic-",
    ),
  );
  const output = path.join(directory, filename);
  await run(process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-i",
      input,
      "-map",
      "0:v:0",
      "-map",
      "0:a?",
      "-vf",
      "scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1",
      "-af",
      "loudnorm=I=-14:TP=-1.5:LRA=11",
      ...softwareH264Options(undefined,"veryfast"),
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "256k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      output,
    ],
    { windowsHide: true, timeout: 300000 },
  );
  registerStudioOutput(output);
  return { file: output, report: await qualityCheck({ source: output }) };
}
