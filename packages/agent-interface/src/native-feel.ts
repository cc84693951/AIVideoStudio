import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import { z } from "zod";
import { mkdtemp, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { studioVideo } from "./delivery-assets.js";
import { registerStudioOutput } from "./output-registry.js";
const run = promisify(execFile);
export async function createNativeFeel(raw: unknown) {
  const request = z
    .object({
      source: z.string(),
      strength: z.enum(["light", "medium", "strong"]).default("medium"),
      grain: z.boolean().default(true),
      vignette: z.boolean().default(true),
      halation: z.boolean().default(false),
      phoneCompress: z.boolean().default(false),
      seed: z.number().int().min(0).max(2147483647).default(42),
    })
    .parse(raw);
  const source = await studioVideo(request.source);
  const probe = await run(
    process.env.FFPROBE_BIN ?? "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height",
      "-of",
      "json",
      source,
    ],
    { windowsHide: true },
  );
  const stream = JSON.parse(probe.stdout).streams[0] as {
    width: number;
    height: number;
  };
  if (!stream?.width || !stream.height) throw new Error("视频轨无效");
  const intensity = { light: 0.5, medium: 1, strong: 1.6 }[request.strength];
  const border = Math.max(
    2,
    2 *
      Math.round(
        (Math.min(stream.width, stream.height) * 0.008 * intensity) / 2,
      ),
  );
  const x = (border * 0.6).toFixed(3),
    y = (border * 0.45).toFixed(3);
  const filters = [
    "crop=" +
      (stream.width - 2 * border) +
      ":" +
      (stream.height - 2 * border) +
      ":x='" +
      border +
      "+sin(t*4.3+" +
      request.seed +
      ")*" +
      x +
      "':y='" +
      border +
      "+sin(t*3.1+" +
      request.seed +
      ")*" +
      y +
      "',scale=" +
      stream.width +
      ":" +
      stream.height +
      ":flags=lanczos",
  ];
  if (request.grain)
    filters.push(
      "noise=alls=" +
        Math.round(3 * intensity) +
        ":allf=t+u:all_seed=" +
        request.seed,
    );
  if (request.vignette)
    filters.push("vignette=angle=PI/" + (8 / intensity).toFixed(4));
  if (request.phoneCompress) filters.push("fps=30");
  let graph = "[0:v]" + filters.join(",") + "[base]";
  let output = "[base]";
  if (request.halation) {
    graph +=
      ";[base]split[a][b];[b]gblur=sigma=8,lutrgb=r='clip(1.5*val-153,0,255)':g='clip(1.5*val-153,0,255)':b='clip(1.5*val-153,0,255)'[halo];[a][halo]blend=all_mode=screen:all_opacity=0.08[final]";
    output = "[final]";
  }
  const directory = await mkdtemp(path.join(path.dirname(source), "native-")),
    file = path.join(directory, "native-feel.mp4");
  await run(
    process.env.FFMPEG_BIN ?? "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-i",
      source,
      "-filter_complex_threads",
      "1",
      "-filter_complex",
      graph,
      "-map",
      output,
      "-map",
      "0:a?",
      ...softwareH264Options(request.phoneCompress ? 27 : 18,"veryfast"),
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "copy",
      "-movflags",
      "+faststart",
      file,
    ],
    { windowsHide: true, timeout: 300000 },
  );
  registerStudioOutput(file);
  const reportFile = path.join(directory, "report.json");
  await writeFile(
    reportFile,
    JSON.stringify({ source, file, options: request, filter: graph }, null, 2),
  );
  return { file, reportFile };
}
