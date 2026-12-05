import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { TimelineSpecSchema } from "@platform/contracts";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";
import { exportLocalVideo } from "../packages/agent-interface/src/render-local.js";

const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "core-entrypoints-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state"); process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs");
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg", ffprobe = process.env.FFPROBE_BIN ?? "ffprobe";
const source = path.join(directory, "原始素材 & literal.mkv"), voice = path.join(directory, "口播 & literal.wav");
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=160x90:r=24:d=0.6", "-vf", "setsar=2/1", "-c:v", "ffv1", "-pix_fmt", "yuv444p", source], { windowsHide: true });
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.2", "-ar", "48000", voice], { windowsHide: true });
const server = createSidecarHttpServer({ neowowCliMjsPath: null, gatewayStarter: async () => {} }); server.listen(0, "127.0.0.1"); await once(server, "listening");
const base = "http://127.0.0.1:" + (server.address() as any).port, calls: any[] = [];
async function api(route: string, body?: any, method = body ? "POST" : "GET") {
  const response = await fetch(base + route, { method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json() as any; calls.push({ method, path: route, status: response.status }); assert(response.ok, JSON.stringify(data)); return data;
}
try {
  assert.equal((await api("/api/health")).status, "ok");
  const first = await api("/api/project", { productName: "基础接口验收甲", productDescription: "展示商品原始外观与设计细节。", style: "开箱测评" });
  const second = await api("/api/project", { productName: "基础接口验收乙", productDescription: "展示商品原始外观与设计细节。", style: "开箱测评" });
  const topic = await api("/api/project?lane=topic", { lane: "topic", topic: "隔离主题", name: "隔离主题" });
  const projects = await api("/api/project?lane=commerce"); assert.equal(projects.length, 2); assert(!projects.some((p: any) => p.id === topic.id));
  const renamed = await api("/api/project/" + first.id, { name: "修改后的项目", productName: "修改后的商品" }, "PATCH");
  assert.equal(renamed.snapshot.sku.productName, "修改后的商品"); assert.equal((await api("/api/project/" + first.id)).id, first.id);
  const analysis = await api("/api/media/analyze", { file: source }); assert.equal(analysis.streams[0].width, 160); assert.equal(analysis.streams[0].height, 90);
  assert(analysis.streams.some((s: any) => s.sample_aspect_ratio === "2:1"));
  const reference = await api("/api/replicate/analyze", { source }); assert(reference.reference && reference.shots.length >= 1);
  assert(reference.shots.every((shot: any) => shot.durationSec > 0));
  const homogeneity = await api("/api/insights/homogeneity?lane=commerce"), styles = await api("/api/insights/styles?lane=commerce");
  assert.equal(homogeneity.projectCount, 2); assert.equal(styles.styles["开箱测评"], 2); assert(homogeneity.pairs.some((p: any) => p.similarity >= .55));
  assert.equal((await api("/api/tasks")).tasks.length, 0);
  const timeline = TimelineSpecSchema.parse({ projectId: first.id, title: "混源： [A] \\ 中文", scenario: "commerce", aspectRatio: "1:1", fps: 30, totalDurationSec: 1.2, voiceStemPath: voice, bgmMood: "none", bgmVolume: 0, forceSoftware: true, shots: [
    { shotId: "video", role: "scene", narration: "查看真实细节", headline: "", startSec: 0, durationSec: .6, preserveOriginalPixels: false, visualAssetPath: source },
    { shotId: "image", role: "scene", narration: "查看原始图片", headline: "", startSec: .6, durationSec: .6, preserveOriginalPixels: true, visualAssetPath: path.resolve("packages/desktop-app/src/media/pocket.png"), motionPreset: "parallax_push_in" },
  ], captions: [{ id: "c1", text: "中文: [方括号] \\ 特殊字符", startSec: 0, endSec: 1.2, words: [{ word: "中文", startSec: 0, endSec: 1.2 }] }] });
  const rendered = await exportLocalVideo({ timeline });
  const output = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=width,height,pix_fmt,sample_aspect_ratio,r_frame_rate,nb_read_frames:format=duration", "-of", "json", rendered.mp4Path], { encoding: "utf8", windowsHide: true }));
  const video = output.streams[0]; assert.equal(video.width, 1080); assert.equal(video.height, 1080); assert.equal(video.pix_fmt, "yuv420p"); assert.equal(video.sample_aspect_ratio, "1:1"); assert.equal(video.r_frame_rate, "30/1"); assert.equal(Number(video.nb_read_frames), 36);
  const target = base + "/api/output/" + encodeURIComponent(rendered.mp4Path);
  const head = await fetch(target, { method: "HEAD" }); assert.equal(head.status, 200); assert.equal(Number(head.headers.get("Content-Length")), (await fs.stat(rendered.mp4Path)).size);
  const range = await fetch(target, { headers: { Range: "bytes=0-15" } }); assert.equal(range.status, 206); assert.equal((await range.arrayBuffer()).byteLength, 16);
  const file = await fetch(base + reference.reference); assert.equal(file.status, 200);
  assert.equal(createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex"), createHash("sha256").update(await fs.readFile(reference.file)).digest("hex"));
  const privateFile = path.join(directory, "unregistered.txt"); await fs.writeFile(privateFile, "private-fixture");
  const denied = await fetch(base + "/api/files/" + encodeURIComponent(privateFile)); assert(!denied.ok); assert(!(await denied.text()).includes("private-fixture"));
  const works = await api("/api/works?lane=commerce"); assert(works.some((w: any) => w.mp4Path === rendered.mp4Path));
  await api("/api/project/" + second.id, undefined, "DELETE"); assert(!(await fetch(base + "/api/project/" + second.id)).ok); assert.equal((await api("/api/project?lane=commerce")).length, 1);
  const ui = await promisify(execFile)("python", ["-X", "utf8", "scripts/verify-core-entrypoints-ui.py"], { windowsHide: true, timeout: 180000, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", STUDIO_FIXTURE_BASE: base, STUDIO_FIXTURE_SOURCE: source, STUDIO_FIXTURE_DIRECTORY: directory } });
  process.stdout.write(ui.stdout); process.stderr.write(ui.stderr);
  await fs.writeFile(path.join(root, "基础接口与混源真实出片验收.json"), JSON.stringify({ passed: true, directory, calls, mixedMedia: output, rendered, reference, checks: ["project create/list/read/patch/delete and lane isolation", "homogeneity and style statistics", "media analysis and reference scene analysis with local copied source", "task list", "actual 24fps YUV444 SAR2 video plus PNG normalizes to 1080 YUV420 SAR1 30fps and 36 frames", "Chinese and literal text punctuation survives real subtitle rendering", "ampersand and Unicode local paths are passed literally to FFmpeg", "registered asset/output reads, HEAD and HTTP byte range", "unregistered file content is refused", "finished video appears in works list"], scope: "actual HTTP/local media, no script or AI provider dispatch" }, null, 2));
  console.log("PASS core project APIs, analysis, file/range/works boundaries and mixed-format actual MP4 + editable draft");
} finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
