import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import { studioStateRoot } from "./studio-paths.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { realpath, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
const run = promisify(execFile);

async function localSource(file: string) {
  if (!path.isAbsolute(file) || /^[/\\]{2}/.test(file))
    throw new Error("请选择本机音视频文件");
  return realpath(file);
}
export async function analyzeLocalMedia(raw: unknown) {
  const { file } = z.object({ file: z.string().min(1) }).parse(raw);
  const source = await localSource(file);
  const result = await run(process.env.FFPROBE_BIN ?? "ffprobe",
    ["-v", "error", "-show_format", "-show_streams", "-of", "json", source],
    { windowsHide: true },
  );
  const metadata = JSON.parse(result.stdout);
  return {
    file: source,
    duration: Number(metadata.format.duration),
    streams: metadata.streams,
    format: metadata.format,
  };
}
const editSchema = z.object({
  file: z.string().min(1),
  clips: z
    .array(
      z.object({ start: z.number().nonnegative(), end: z.number().positive() }),
    )
    .min(1)
    .max(1000),
  speed: z.number().min(0.5).max(2).default(1),
  volume: z.number().min(0).max(2).default(1),
  muted: z.boolean().default(false),
  fps:z.number().positive().max(120).optional(),
});
export async function editLocalMedia(raw: unknown,signal?:AbortSignal) {
  const input = editSchema.parse(raw);
  const metadata = await analyzeLocalMedia({ file: input.file });
  if (
    !metadata.streams.some(
      (stream: { codec_type: string }) => stream.codec_type === "video",
    )
  )
    throw new Error("剪辑需要含画面的视频");
  const audio = metadata.streams.some(
    (stream: { codec_type: string }) => stream.codec_type === "audio",
  );
  if (!Number.isFinite(metadata.duration) || metadata.duration > 7200)
    throw new Error("本机剪辑支持两小时以内的视频");
  if (
    input.clips.some(
      (clip) => clip.end <= clip.start || clip.end > metadata.duration + 0.05,
    )
  )
    throw new Error("片段起止时间超出视频范围");
  const root = path.resolve(studioStateRoot(), "media");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, "edit-"));
  const files: string[] = [];
  const rate=String(metadata.streams.find((s:any)=>s.codec_type==="video").r_frame_rate??"30/1").split("/");
  const fps=input.fps??(Math.min(120,Number(rate[0])/(Number(rate[1])||1))||30);
  for (const [index, clip] of input.clips.entries()) {
    const name = "clip-" + index + ".mp4";
    const args = [
      "-v",
      "error",
      "-nostdin",
      "-ss",
      String(clip.start),
      "-t",
      String(clip.end - clip.start),
      "-i",
      metadata.file,
      "-map",
      "0:v:0",
      "-vf",
      "setpts=(PTS-STARTPTS)/" +
        input.speed +
        ",scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1",
      "-r",
      String(fps),
      ...softwareH264Options(undefined,"veryfast"),
      "-pix_fmt",
      "yuv420p",
    ];
    if (audio && !input.muted)
      args.push(
        "-map",
        "0:a:0",
        "-af",
        "asetpts=PTS-STARTPTS,atempo=" +
          input.speed +
          ",volume=" +
          input.volume,
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-b:a",
        "256k",
      );
    else args.push("-an");
    args.push("-t", String((clip.end - clip.start) / input.speed), name);
    await run(process.env.FFMPEG_BIN ?? "ffmpeg", args, {
      cwd: directory,
      windowsHide: true,
      timeout: 600000,
      signal,
    });
    files.push(name);
  }
  await writeFile(
    path.join(directory, "concat.txt"),
    files.map((file) => "file '" + file + "'").join("\n"),
  );
  const file = path.join(directory, "edited.mp4");
  await run(process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-f",
      "concat",
      "-safe",
      "1",
      "-i",
      "concat.txt",
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      file,
    ],
    { cwd: directory, windowsHide: true, timeout: 120000, signal },
  );
  const result = await analyzeLocalMedia({ file });
  await writeFile(
    path.join(directory, "edit.json"),
    JSON.stringify({ input, result }, null, 2),
  );
  return result;
}
