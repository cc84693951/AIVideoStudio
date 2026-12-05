import {execFile} from "node:child_process";
import {promisify} from "node:util";
import { execFileSync, spawn } from "node:child_process";
import { resolveCanvasSize, type TimelineSpec } from "@platform/contracts";
import {softwareH264Encoder} from "./h264-software.js";

export * from "./motion-math.js";

export type H264EncoderName =
  | "h264_nvenc"
  | "h264_qsv"
  | "h264_amf"
  | "h264_videotoolbox"
  | "h264_mf"
  | "libopenh264"
  | "libx264";

const ENCODER_PRIORITY: H264EncoderName[] = [
  "h264_nvenc",
  "h264_qsv",
  "h264_amf",
  "h264_videotoolbox",
  "h264_mf",
  "libopenh264",
  "libx264",
];

const encoderCache=new Map<string,H264EncoderName>();
const encoderProbes=new Map<string,Promise<H264EncoderName>>();
function advertisedEncoder(output:string):H264EncoderName|undefined{return ENCODER_PRIORITY.find(candidate=>new RegExp("\\b"+candidate+"\\b").test(output));}
export function detectPreferredH264EncoderAsync(ffmpegBin=process.env.FFMPEG_BIN??"ffmpeg"):Promise<H264EncoderName>{
 const cached=encoderCache.get(ffmpegBin);if(cached)return Promise.resolve(cached);const pending=encoderProbes.get(ffmpegBin);if(pending)return pending;
 const operation=promisify(execFile)(ffmpegBin,["-hide_banner","-encoders"],{encoding:"utf8",windowsHide:true,timeout:60000}).then(result=>{const encoder=advertisedEncoder(result.stdout);if(!encoder)throw new Error("未发现H.264编码器");encoderCache.set(ffmpegBin,encoder);return encoder;}).finally(()=>encoderProbes.delete(ffmpegBin));encoderProbes.set(ffmpegBin,operation);return operation;
}
export function detectPreferredH264Encoder(ffmpegBin = process.env.FFMPEG_BIN??"ffmpeg"): H264EncoderName {
  if(process.env.STUDIO_FORCE_SOFTWARE_ENCODING==="1")return softwareH264Encoder(ffmpegBin);
  const cached=encoderCache.get(ffmpegBin);if(cached)return cached;
  try {
    const out = execFileSync(ffmpegBin, ["-hide_banner", "-encoders"], {
      encoding: "utf8",
      windowsHide: true,
      timeout:60000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    for (const candidate of ENCODER_PRIORITY) {
      if (new RegExp(`\\b${candidate}\\b`).test(out)) {
        encoderCache.set(ffmpegBin,candidate);return candidate;
      }
    }
  } catch {
    // Fallback if ffmpeg is not yet attached
  }
  return process.platform === "darwin" ? "h264_videotoolbox" : "h264_mf";
}

export interface RawFrameRenderOptions {
  timeline: TimelineSpec;
  outputMp4Path: string;
  ffmpegBin?: string;
  encoder?: H264EncoderName;
  renderFrameRgba: (frameIndex: number, width: number, height: number) => Promise<Uint8Array> | Uint8Array;
}

export async function renderRgbaFramesToMp4(opts: RawFrameRenderOptions): Promise<{
  outputMp4Path: string;
  totalFrames: number;
  encoderUsed: H264EncoderName;
}> {
  const ffmpegBin = opts.ffmpegBin ?? process.env.FFMPEG_BIN ?? "ffmpeg";
  const encoder = opts.encoder ?? detectPreferredH264Encoder(ffmpegBin);
  const { width, height } = resolveCanvasSize(opts.timeline.aspectRatio);
  const fps = opts.timeline.fps;
  const totalFrames = Math.max(1, Math.round(opts.timeline.totalDurationSec * fps));

  const args = [
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${width}x${height}`,
    "-r",
    String(fps),
    "-i",
    "pipe:0",
    "-c:v",
    encoder,
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    opts.outputMp4Path,
  ];

  const child = spawn(ffmpegBin, args, { stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
  let stderrTail = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString("utf8")).slice(-2000);
  });

  const completed = new Promise<void>((resolve, reject) => {
    child.once("close", code => code === 0 ? resolve() : reject(new Error(`FFmpeg rawvideo encode exited with ${code}: ${stderrTail}`)));
    child.once("error", reject);
    child.stdin.on("error", reject);
  });
  // Attach immediately so an early encoder failure cannot become an unhandled stream error.
  void completed.catch(() => {});
  const expectedByteLength = width * height * 4;
  try { for (let frame = 0; frame < totalFrames; frame++) {
    const rgba = await opts.renderFrameRgba(frame, width, height);
    if (rgba.byteLength !== expectedByteLength) {
      child.stdin.destroy();
      throw new Error(
        `Frame ${frame} RGBA buffer mismatch: expected ${expectedByteLength} bytes, got ${rgba.byteLength}`
      );
    }
    if (!child.stdin.write(rgba)) {
      let onDrain!: () => void;
      const drained = new Promise<void>(resolve => { onDrain = resolve; child.stdin.once("drain", onDrain); });
      try { await Promise.race([drained, completed.then(() => { throw new Error("FFmpeg exited before receiving every frame"); })]); }
      finally { child.stdin.removeListener("drain", onDrain); }
    }
  }
  child.stdin.end();

  await completed;
  } catch (error) { child.stdin.destroy(); child.kill(); await completed.catch(() => {}); throw error; }

  return { outputMp4Path: opts.outputMp4Path, totalFrames, encoderUsed: encoder };
}
