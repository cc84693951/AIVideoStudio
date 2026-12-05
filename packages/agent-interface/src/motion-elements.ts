import {studioFontFile,studioFontFamily} from "../../core-renderer/src/fonts.js";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { TimelineSpecSchema, resolveCanvasSize } from "@platform/contracts";
import { renderRgbaFramesToMp4 } from "../../core-renderer/src/index.js";
import { softwareH264Encoder } from "../../core-renderer/src/h264-software.js";
import { studioStateRoot } from "./studio-paths.js";
import { registerStudioAsset } from "./output-registry.js";
import { withLocalRenderSlot } from "./local-render-gate.js";

const schema = z.object({ kind: z.enum(["title", "caption"]).default("title"), text: z.string().trim().min(1).max(240), subtitle: z.string().max(160).default(""), aspect: z.enum(["9:16", "16:9", "1:1", "3:4"]).default("9:16"), duration: z.coerce.number().min(.5).max(30).default(2.5), out: z.string().min(1).max(2048).refine(value => path.extname(value).toLowerCase() === ".mp4", "动效元素输出需为.mp4文件").optional() }).strict();
type Request = z.infer<typeof schema>;
const spring = (seconds: number) => seconds <= 0 ? 0 : 1 - Math.exp(-8 * seconds) * Math.cos(13 * seconds);
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const USAGE = "render:element --kind title|caption --text <文字> [--subtitle <副标题>] [--aspect 9:16|16:9|1:1|3:4] [--duration <秒>] [--out <file.mp4>]";
export function motionElementArgs(args: string[]) {
  const value: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index].replace(/^--/, "");
    if (!args[index].startsWith("--") || !["kind", "text", "subtitle", "aspect", "duration", "out"].includes(name) || args[index + 1] === undefined)
      throw new Error(USAGE);
    if (Object.hasOwn(value, name)) throw new Error("参数重复：" + args[index]);
    value[name] = args[index + 1];
  }
  return schema.parse(value);
}
export const MOTION_ELEMENT_USAGE = USAGE;
function textLayout(context: { font: string; measureText(text: string): { width: number } }, text: string, maxWidth: number, font: number) {
  context.font = `700 ${font}px "Studio Motion", "Microsoft YaHei", sans-serif`;
  const lines: string[] = []; let line = "";
  for (const character of Array.from(text)) {
    if (character === "\n" || (line && context.measureText(line + character).width > maxWidth)) { lines.push(line); line = character === "\n" ? "" : character; }
    else line += character;
  }
  if (line) lines.push(line);
  return lines;
}
export function renderMotionElement(raw: unknown) { const request = schema.parse(raw); return withLocalRenderSlot(() => render(request)); }
async function render(request: Request) {
  const root = path.join(studioStateRoot(), "elements");
  await fs.mkdir(root, { recursive: true });
  const directory = await fs.mkdtemp(path.join(root, request.kind + "-"));
  const file = request.out ? path.resolve(request.out) : path.join(directory, "element.mp4");
  if (path.extname(file).toLowerCase() !== ".mp4") throw new Error("动效元素输出需为.mp4文件");
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), ".element-" + randomUUID() + ".mp4");
  const { width, height } = resolveCanvasSize(request.aspect), fps = 30;
  const canvas = createCanvas(width, height), ctx = canvas.getContext("2d");
  const fontFile = studioFontFile();
  if (existsSync(fontFile)) GlobalFonts.registerFromPath(fontFile, "Studio Motion");
  let font = Math.min(width * .098, height * .09);
  let lines = textLayout(ctx, request.text, width * .79, font);
  while (lines.length * font * 1.3 > height * .58 && font > 28) { font *= .9; lines = textLayout(ctx, request.text, width * .79, font); }
  const words = Array.from(new Intl.Segmenter("zh", { granularity: "word" }).segment(request.text)).map(item => item.segment).filter(item => item.trim()).flatMap(word => textLayout(ctx, word, width * .79, font));
  const timeline = TimelineSpecSchema.parse({ projectId: "motion-" + randomUUID(), title: request.text, scenario: "topic", aspectRatio: request.aspect, fps, totalDurationSec: request.duration, bgmMood: "none", bgmVolume: 0, shots: [{ shotId: "motion", role: "hook", narration: request.text, headline: request.text, startSec: 0, durationSec: request.duration }] });
  try {
    const encoded = await renderRgbaFramesToMp4({ timeline, outputMp4Path: temporary, encoder: softwareH264Encoder(), renderFrameRgba(frame) {
      const time = frame / fps;
      const gradient = ctx.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, "#111827"); gradient.addColorStop(1, "#182e39"); ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
      const glow = ctx.createRadialGradient(width * .7, height * .36, 0, width * .7, height * .36, width * .8); glow.addColorStop(0, "rgba(73,186,190,0.18)"); glow.addColorStop(1, "rgba(73,186,190,0)"); ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
      ctx.save(); ctx.globalAlpha = clamp((request.duration - time) / .25);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      if (request.kind === "title") {
        const entrance = spring(time), top = height * .46 - (lines.length - 1) * font * .65;
        lines.forEach((line, index) => { const age = time - index * .07; ctx.save(); ctx.globalAlpha *= clamp(age * 4); ctx.translate(width / 2, top + index * font * 1.3 + (1 - spring(age)) * height * .045); const scale = .9 + .1 * spring(age); ctx.scale(scale, scale); ctx.font = `700 ${font}px "Studio Motion", "Microsoft YaHei", sans-serif`; ctx.fillStyle = "#f5f4ec"; ctx.shadowColor = "rgba(116,222,217,0.35)"; ctx.shadowBlur = 18 * clamp(age * 3); ctx.fillText(line, 0, 0); ctx.restore(); });
        ctx.fillStyle = "#82ddd0"; ctx.fillRect(width * .38, top + lines.length * font * 1.3 + 12, width * .24 * clamp(entrance), 5);
        if (request.subtitle) { ctx.font = `500 ${Math.round(font * .34)}px "Studio Motion", "Microsoft YaHei", sans-serif`; const subtitles = textLayout(ctx, request.subtitle, width * .8, font * .34); ctx.globalAlpha *= clamp((time - .25) * 3); ctx.fillStyle = "#b5c5c8"; subtitles.forEach((line, index) => ctx.fillText(line, width / 2, top + lines.length * font * 1.3 + font * .8 + index * font * .5)); }
      } else {
        const step = Math.min(.24, Math.max(.025, (request.duration - .45) / Math.max(1, words.length))), gap = font * .18;
        const rows: { word: string; index: number; width: number }[][] = [[]]; ctx.font = `700 ${font}px "Studio Motion", "Microsoft YaHei", sans-serif`;
        words.forEach((word, index) => { const item = { word, index, width: ctx.measureText(word).width }; const row = rows[rows.length - 1]; if (row.length && row.reduce((sum, cell) => sum + cell.width + gap, 0) + item.width > width * .82) rows.push([item]); else row.push(item); });
        rows.forEach((row, rowIndex) => { let x = (width - row.reduce((sum, item) => sum + item.width, 0) - Math.max(0, row.length - 1) * gap) / 2; row.forEach(item => { const age = time - item.index * step; ctx.save(); ctx.globalAlpha *= clamp(age * 8); ctx.translate(x + item.width / 2, height * .5 + (rowIndex - (rows.length - 1) / 2) * font * 1.35 + (1 - spring(age)) * font * .45); const scale = .7 + .3 * spring(age); ctx.scale(scale, scale); ctx.fillStyle = age < .35 ? "#9ff0d5" : "#f5f4ec"; ctx.shadowColor = "rgba(115,235,206,0.45)"; ctx.shadowBlur = age < .35 ? 18 : 0; ctx.fillText(item.word, 0, 0); ctx.restore(); x += item.width + gap; }); });
      }
      ctx.restore();
      const data = ctx.getImageData(0, 0, width, height).data;
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } });
    await fs.rename(temporary, file); registerStudioAsset(file);
    const result = { kind: request.kind, file, url: "/api/files/" + encodeURIComponent(file), width, height, fps, duration: encoded.totalFrames / fps, totalFrames: encoded.totalFrames, encoderUsed: encoded.encoderUsed };
    await fs.writeFile(path.join(directory, "element.json"), JSON.stringify({ ...request, ...result }, null, 2));
    return result;
  } finally { await fs.unlink(temporary).catch(() => {}); }
}
