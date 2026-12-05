import {studioFontFile,studioFontFamily} from "../../core-renderer/src/fonts.js";
import { TimelineSpecSchema, type TimelineSpec } from "@platform/contracts";
import { z } from "zod";
import {
  mkdir,
  mkdtemp,
  writeFile,
  readFile,
  copyFile,
} from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import QRCode from "qrcode";
import { createCarouselCards } from "./carousel-cards.js";
import { studioStateRoot } from "./studio-paths.js";
import { exportLocalVideo } from "./render-local.js";
const run = promisify(execFile);
const schema = z.object({
  kind: z.enum([
    "shop-qr",
    "end-card",
    "storyboard-grid",
    "storyboard-film",
    "carousel",
    "carousel-cards",
  ]),
  timeline: TimelineSpecSchema,
  title: z.string().max(160).optional(),
  subtitle: z.string().max(500).default(""),
  shopUrl: z.string().url().max(1500).optional(),
  foreground: z.string().optional(),
  width: z.coerce.number().positive().transform(v=>Math.max(1,Math.min(1920,Math.round(v)))).default(1080),
  height: z.coerce.number().positive().transform(v=>Math.max(1,Math.min(1920,Math.round(v)))).default(1440),
  theme: z.string().max(80).default("dark"),
  images: z.array(z.string().min(1)).max(100).optional(),
});
function wrap(value: string, length: number, lines = 8) {
  return value
    .split(/\r?\n/)
    .flatMap((line) =>
      Array.from(
        { length: Math.max(1, Math.ceil(Array.from(line).length / length)) },
        (_, i) =>
          Array.from(line)
            .slice(i * length, (i + 1) * length)
            .join(""),
      ),
    )
    .slice(0, lines)
    .join("\n");
}
async function localImage(value: string | undefined, directory: string) {
  if (!value) return;
  const data = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    value,
  );
  if (data) {
    if (data[2].length > 16 * 1024 * 1024) throw new Error("图片过大");
    const file = path.join(directory, "input." + data[1]);
    await writeFile(file, Buffer.from(data[2], "base64"));
    return file;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(value) || /^[/\\]{2}/.test(value))
    throw new Error("请使用本地图片或视频");
  return path.resolve(value);
}
async function imageResult(file: string) {
  return {
    file,
    image:
      "data:image/" +
      (/\.png$/i.test(file) ? "png" : "jpeg") +
      ";base64," +
      (await readFile(file)).toString("base64"),
  };
}
async function ffmpeg(args: string[], cwd: string) {
  await run(
    process.env.FFMPEG_BIN ?? "ffmpeg",
    ["-v", "error", "-nostdin", "-y", ...args],
    { cwd, windowsHide: true, timeout: 180000 },
  );
}
async function storyboard(
  timeline: TimelineSpec,
  foreground: string | undefined,
  directory: string,
) {
  const files: string[] = [];
  for (let i = 0; i < timeline.shots.length; i++) {
    const shot = timeline.shots[i];
    const visual = await localImage(
      shot.visualAssetPath ?? foreground,
      directory,
    );
    const title =
      "镜头 " +
      String(i + 1).padStart(2, "0") +
      "  ·  " +
      shot.durationSec.toFixed(1) +
      " 秒\n" +
      wrap(shot.headline, 22, 2);
    const narration = wrap(shot.narration, 28, 4);
    const titleFile = "title-" + i + ".txt",
      copyFile = "copy-" + i + ".txt";
    await writeFile(path.join(directory, titleFile), title);
    await writeFile(path.join(directory, copyFile), narration);
    const source = visual
      ? ["-i", visual]
      : ["-f", "lavfi", "-i", "color=c=0x223344:s=480x270:r=1"];
    const file = path.join(
      directory,
      "card-" + String(i).padStart(3, "0") + ".png",
    );
    await ffmpeg(
      [
        ...source,
        "-vf",
        "scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2:color=0x182638,pad=480:440:0:0:color=0x101820," +
          "drawtext=fontfile=font.ttc:textfile=" +
          titleFile +
          ":expansion=none:fontsize=19:fontcolor=white:x=16:y=282:line_spacing=4," +
          "drawtext=fontfile=font.ttc:textfile=" +
          copyFile +
          ":expansion=none:fontsize=16:fontcolor=0xB7C5D4:x=16:y=350:line_spacing=4",
        "-frames:v",
        "1",
        file,
      ],
      directory,
    );
    files.push(file);
  }
  return files;
}
export async function createProductionAsset(raw: unknown) {
  const request = schema.parse(raw),
    timeline = request.timeline;
  const root = path.join(studioStateRoot(), "production", timeline.scenario);
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, "asset-"));
  await copyFile(
    studioFontFile(),
    path.join(directory, "font.ttc"),
  );
  await writeFile(
    path.join(directory, "request.json"),
    JSON.stringify(request, null, 2),
  );
  if (request.kind === "shop-qr") {
    if (!request.shopUrl) throw new Error("请填写店铺链接");
    const file = path.join(directory, "shop-qr.png");
    await QRCode.toFile(file, request.shopUrl, {
      width: 640,
      margin: 4,
      errorCorrectionLevel: "M",
    });
    return imageResult(file);
  }
  if (request.kind === "end-card") {
    const title = wrap(
      request.title ?? timeline.brand?.outroText ?? timeline.title,
      18,
      4,
    );
    const subtitle = wrap(request.subtitle, 26, 5);
    await writeFile(path.join(directory, "title.txt"), title);
    await writeFile(path.join(directory, "subtitle.txt"), subtitle);
    const inputs = ["-f", "lavfi", "-i", "color=c=0x13212e:s=1080x1920:r=1"];
    const filters = [
      "[0:v]drawbox=x=80:y=180:w=920:h=12:color=" +
        (timeline.brand?.color ?? "#84dbb8").replace("#", "0x") +
        ":t=fill," +
        "drawtext=fontfile=font.ttc:textfile=title.txt:expansion=none:fontsize=58:line_spacing=18:fontcolor=white:x=(w-text_w)/2:y=360," +
        "drawtext=fontfile=font.ttc:textfile=subtitle.txt:expansion=none:fontsize=34:line_spacing=15:fontcolor=0xc5d3df:x=(w-text_w)/2:y=800[card]",
    ];
    let out = "[card]";
    if (request.shopUrl) {
      await QRCode.toFile(path.join(directory, "qr.png"), request.shopUrl, {
        width: 360,
        margin: 4,
        errorCorrectionLevel: "M",
      });
      inputs.push("-i", "qr.png");
      filters.push("[card][1:v]overlay=x=(W-w)/2:y=1230[final]");
      out = "[final]";
    }
    const file = path.join(directory, "end-card.png");
    await ffmpeg(
      [
        ...inputs,
        "-filter_complex_threads",
        "1",
        "-filter_complex",
        filters.join(";"),
        "-map",
        out,
        "-frames:v",
        "1",
        file,
      ],
      directory,
    );
    return imageResult(file);
  }
  if (request.kind === "carousel-cards") return createCarouselCards({ timeline, directory, width:request.width, height:request.height, theme:request.theme, title:request.title });
  if (request.kind === "carousel") {
    if (!request.images?.length) throw new Error("请至少选择一张轮播图片");
    const images = await Promise.all(
      request.images.map((file) => localImage(file, directory)),
    );
    const result = await exportLocalVideo({
      timeline: {
        ...timeline,
        title: timeline.title + " · 图文轮播",
        plateVideoPath: undefined,
        shots: timeline.shots.map((shot, index) => ({
          ...shot,
          visualAssetPath: images[index % images.length],
          motionPreset: "parallax_push_in",
        })),
      },
    });
    return { ...result, directory };
  }
  const files = await storyboard(timeline, request.foreground, directory);
  if (request.kind === "storyboard-film") {
    const result = await exportLocalVideo({
      timeline: {
        ...timeline,
        title: timeline.title + " · 分镜样片",
        aspectRatio: "16:9",
        plateVideoPath: undefined,
        shots: timeline.shots.map((shot, index) => ({
          ...shot,
          visualAssetPath: files[index],
          motionPreset: "static_locked",
        })),
      },
    });
    return { ...result, directory };
  }
  const columns = Math.min(3, files.length),
    rows = Math.ceil(files.length / columns),
    file = path.join(directory, "storyboard-grid.jpg");
  const inputs = files.flatMap((_, index) => [
    "-i",
    "card-" + String(index).padStart(3, "0") + ".png",
  ]);
  const pads = files.map((_, index) => "[" + index + ":v]").join("");
  const layout = files
    .map(
      (_, index) =>
        12 +
        (index % columns) * 492 +
        "_" +
        (12 + Math.floor(index / columns) * 452),
    )
    .join("|");
  const filter =
    files.length === 1
      ? "[0:v]pad=504:464:12:12:color=0x0c1720[grid]"
      : pads +
        "xstack=inputs=" +
        files.length +
        ":layout=" +
        layout +
        ":fill=0x0c1720,pad=" +
        (columns * 492 + 12) +
        ":" +
        (rows * 452 + 12) +
        ":0:0:color=0x0c1720[grid]";
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex_threads",
      "1",
      "-filter_complex",
      filter,
      "-map",
      "[grid]",
      "-frames:v",
      "1",
      file,
    ],
    directory,
  );
  return { ...(await imageResult(file)), cards: files, directory };
}
