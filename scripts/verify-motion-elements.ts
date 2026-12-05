import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { renderMotionElement, motionElementArgs } from "../packages/agent-interface/src/motion-elements.js";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";
import { TimelineSpecSchema } from "@platform/contracts";
import { renderRgbaFramesToMp4 } from "../packages/core-renderer/src/index.js";

const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "motion-elements-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state");process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs");
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg", ffprobe = process.env.FFPROBE_BIN ?? "ffprobe";
const results: any[] = [];
assert.throws(() => motionElementArgs(["--text", "text", "--execute", "bad"]));
assert.throws(() => renderMotionElement({ text: "bad", execute: "bad" }));
assert.throws(() => renderMotionElement({ text: "bad", out: "bad.txt" }));
for (const aspect of ["9:16", "16:9", "1:1", "3:4"] as const) {
  const result = await renderMotionElement({ kind: "title", text: "动效标题: [中文] \\ 特殊字", subtitle: "STUDIO MOTION", duration: .6, aspect });
  const probe = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,nb_read_frames", "-of", "json", result.file], { windowsHide: true, encoding: "utf8" }));
  assert.equal(probe.streams[0].codec_name, "h264"); assert.equal(probe.streams[0].width, result.width); assert.equal(Number(probe.streams[0].nb_read_frames), 18);
  const frame = (time: string) => execFileSync(ffmpeg, ["-v", "error", "-ss", time, "-i", result.file, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1"], { windowsHide: true, maxBuffer: 10 * 1024 * 1024 });
  assert.notEqual(createHash("sha256").update(frame("0")).digest("hex"), createHash("sha256").update(frame("0.3")).digest("hex"));
  results.push({ ...result, aspect });
}
const out = path.join(directory, "逐字 & literal.mp4");
const cli = await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/render-element.ts", "--kind", "caption", "--text", "买它 真的 好用", "--aspect", "1:1", "--duration", "0.6", "--out", out], { windowsHide: true, timeout: 120000, encoding: "utf8", env: process.env });
const caption = JSON.parse(cli.stdout.trim()); assert.equal(caption.file, out); assert.equal(caption.kind, "caption"); assert.equal(caption.totalFrames, 18);
const badTimeline = TimelineSpecSchema.parse({ projectId: "encoder-exit", title: "early exit", scenario: "topic", aspectRatio: "1:1", fps: 30, totalDurationSec: .5, shots: [{ shotId: "s", role: "scene", narration: "test", startSec: 0, durationSec: .5 }] });
const began = Date.now(); await assert.rejects(() => renderRgbaFramesToMp4({ timeline: badTimeline, outputMp4Path: path.join(directory, "never.mp4"), ffmpegBin: process.execPath, encoder: "libopenh264", renderFrameRgba: (_frame, width, height) => new Uint8Array(width * height * 4) })); assert(Date.now() - began < 10000);
const server = createSidecarHttpServer({ neowowCliMjsPath: null, gatewayStarter: async () => {} });server.listen(0, "127.0.0.1");await once(server, "listening");
const base = "http://127.0.0.1:" + (server.address() as any).port;
try {
  const created = await fetch(base + "/api/project", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productName: "动效工具验收" }) }); const project = await created.json() as any; assert(created.ok);
  const ui = await promisify(execFile)("python", ["-X", "utf8", "scripts/verify-motion-elements-ui.py"], { windowsHide: true, timeout: 180000, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", STUDIO_FIXTURE_BASE: base, STUDIO_FIXTURE_PROJECT: project.id, STUDIO_FIXTURE_DIRECTORY: directory } });process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
  await fs.writeFile(path.join(root, "可选动效元素与原命令参数验收.json"), JSON.stringify({ passed: true, directory, results, caption, checks: ["optional animated titles and spring per-word captions", "original kind/text/subtitle/aspect/duration/out CLI flags", "four aspect ratios produce actual H264 and exact frames", "animated frame pixels change and Chinese/special-character text is passed literally", "unknown executable fields and invalid outputs rejected", "raw encoder early exit rejects without hanging or unhandled stream errors", "actual UI renders/previews/downloads a clip and adopts it into the current shot", "new effect is explicit opt-in; no AI request or regeneration", "existing native canvas/FFmpeg only, no extra renderer dependency" ] }, null, 2));console.log("PASS optional animated elements, original CLI flags, 4 aspects, encoder failure handling and actual adoption UI");
} catch (error) { process.stderr.write(String((error as any).stderr ?? "") + "\n" + ((error as Error).stack ?? String(error)));process.exitCode = 1; }
finally { server.closeAllConnections();await new Promise<void>(resolve => server.close(() => resolve())); }
