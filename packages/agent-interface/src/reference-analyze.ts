import {registerStudioAsset,registeredStudioAsset} from "./output-registry.js";
import { studioStateRoot } from "./studio-paths.js";
import path from "node:path";
import { mkdir, mkdtemp, readdir, writeFile,copyFile,stat,readFile,realpath } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { analyzeLocalMedia } from "./media-edit.js";
import { transcribeLocalMedia } from "./transcribe-local.js";
const run = promisify(execFile);

export async function analyzeReference(raw: unknown) {
  const {source,lane}=z.object({source:z.string().trim().min(1),lane:z.enum(["commerce","topic"]).default("commerce")}).parse(raw);
  let file = source;
  const root = path.resolve(studioStateRoot(), "references",lane);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, "reference-"));
  if (/^https?:\/\//i.test(source)) {
    const modules =
      process.env.STUDIO_MEDIA_MODULES ?? path.resolve(".local-media");
    try {
      await run(
        process.env.STUDIO_ASR_PYTHON ?? "python",
        [
          "-X","utf8",
          "-m",
          "yt_dlp",
          "--ignore-config",
          "--no-playlist",
          "--no-progress",
          ...(process.env.FFMPEG_BIN?["--ffmpeg-location",path.dirname(process.env.FFMPEG_BIN)]:[]),
          "--max-filesize",
          "100M",
          "--match-filter",
          "duration <= 300",
          "--merge-output-format",
          "mp4",
          "-f",
          "bv*[height<=1080]+ba/b[height<=1080]/b",
          "-o",
          "reference.%(ext)s",
          "--",
          source,
        ],
        {
          cwd: directory,
          windowsHide: true,
          timeout: 300000,
          maxBuffer: 2 * 1024 * 1024,
          env: {
            ...process.env,
            PYTHONPATH:
              modules +
              (process.env.PYTHONPATH
                ? path.delimiter + process.env.PYTHONPATH
                : ""),
            PYTHONUTF8: "1",
          },
        },
      );
    } catch {
      throw new Error("参考视频下载失败。可先取得本机视频文件，再导入分析。");
    }
    const files = await readdir(directory);
    const downloaded = files.find((name) =>
      /^reference\.(mp4|webm|mkv|mov|flv)$/i.test(name),
    );
    if (!downloaded) throw new Error("没有取得五分钟以内的参考视频");
    file = path.join(directory, downloaded);
  }
  if(!/^https?:\/\//i.test(source)){
    if(!path.isAbsolute(source)||/^[/\\\\]{2}/.test(source))throw new Error("请选择完整本机视频路径");
    if((await stat(source)).size>100*1024*1024)throw new Error("参考视频不得超过100MB");
    const extension=path.extname(source).toLowerCase();
    if(![".mp4",".webm",".mov",".mkv",".m4v"].includes(extension))throw new Error("请选择常见视频文件");
    file=path.join(directory,"source"+extension);await copyFile(source,file);
  }
  const metadata = await analyzeLocalMedia({ file });
  if (
    !metadata.streams.some(
      (stream: { codec_type: string }) => stream.codec_type === "video",
    )
  )
    throw new Error("参考素材需要包含画面");
  if (!Number.isFinite(metadata.duration) || metadata.duration > 300)
    throw new Error("参考分析支持五分钟以内的视频");
  const detected = await run(process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "info",
      "-nostdin",
      "-i",
      metadata.file,
      "-vf",
      "select=gt(scene\\,0.30),showinfo",
      "-an",
      "-f",
      "null",
      "-",
    ],
    { windowsHide: true, timeout: 300000, maxBuffer: 8 * 1024 * 1024 },
  );
  const cuts = Array.from(
    detected.stderr.matchAll(/pts_time:([\d.]+)/g),
    (match) => Number(match[1]),
  )
    .filter((time) => time > 0.1 && time < metadata.duration - 0.1)
    .slice(0, 99);
  const boundaries = [0, ...new Set(cuts), metadata.duration].sort(
    (a, b) => a - b,
  );
  let transcript: Awaited<ReturnType<typeof transcribeLocalMedia>> | undefined;
  let transcriptionError: string | undefined;
  try {
    transcript = await transcribeLocalMedia({ file: metadata.file });
  } catch (error) {
    transcriptionError = error instanceof Error ? error.message : String(error);
  }
  const shots = boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    return {
      start,
      end,
      durationSec: end - start,
      narration:
        transcript?.captions
          .filter((cue) => cue.startSec < end && cue.endSec > start)
          .map((cue) => cue.text)
          .join("") ?? "",
    };
  });
  registerStudioAsset(metadata.file);
  const reference="/api/files/"+encodeURIComponent(metadata.file);
  const result = {
    lane,reference,sourceUrl:reference,
    cuts:shots.map((shot,index)=>({index:index+1,start:shot.start,duration:shot.durationSec})),
    file: metadata.file,
    duration: metadata.duration,
    shots,
    transcript,
    transcriptionError,
  };
  const reportFile = path.join(directory, "analysis.json");
  await writeFile(reportFile, JSON.stringify(result, null, 2));
  return { ...result, reportFile };
}

export async function readAnalyzedReference(reference:string,lane:string){
 if(!reference.startsWith("/api/files/"))throw new Error("请先上传并分析参考片");
 const file=await realpath(decodeURIComponent(reference.slice("/api/files/".length)));
 const root=await realpath(path.join(studioStateRoot(),"references",lane));
 const relative=path.relative(root,file);
 if(!relative||relative.startsWith("..")||path.isAbsolute(relative)||!registeredStudioAsset(file))throw new Error("参考片不属于当前管线的服务端分析");
 const reportFile=path.join(path.dirname(file),"analysis.json");
 if((await stat(reportFile)).size>10*1024*1024)throw new Error("参考分析报告过大");
 const report=JSON.parse(await readFile(reportFile,"utf8"));
 if(report.lane!==lane||report.file!==file||report.reference!==reference||!Array.isArray(report.shots)||!report.shots.length)throw new Error("参考分析报告无效，请重新分析");
 return report;
}
