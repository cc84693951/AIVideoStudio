import {registerStudioAsset} from "./output-registry.js";
import { realpath } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);
export async function previewLocalMedia(raw: unknown) {
  const { file, time } = z
    .object({
      file: z.string().min(1),
      time: z.number().nonnegative().max(7200).default(0),
    })
    .parse(raw);
  if (!path.isAbsolute(file) || /^[/\\]{2}/.test(file))
    throw new Error("请选择本机素材文件");
  const resolved = await realpath(file);
  if (!/\.(png|jpe?g|webp|mp4|mov|mkv|webm|m4v)$/i.test(resolved))
    throw new Error("预览支持图片与视频素材");
  const result = await run(
    process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-ss",
      String(time),
      "-i",
      resolved,
      "-frames:v",
      "1",
      "-vf",
      "scale=480:-2",
      "-f",
      "image2pipe",
      "-c:v",
      "mjpeg",
      "pipe:1",
    ],
    {
      encoding: "buffer",
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 2 * 1024 * 1024,
    },
  );
  registerStudioAsset(resolved);
  return {
    image: "data:image/jpeg;base64," + result.stdout.toString("base64"),
  };
}
