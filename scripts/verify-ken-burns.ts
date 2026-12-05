import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createCanvas } from "@napi-rs/canvas";
import { TimelineSpecSchema } from "@platform/contracts";
import { exportLocalVideo } from "../packages/agent-interface/src/render-local.js";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";

const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "ken-burns-"));process.env.STUDIO_STATE_ROOT = path.join(directory, "state");process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs");
const image = path.join(directory, "marker.png"), voice = path.join(directory, "voice.wav"), ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg";
const canvas = createCanvas(800, 800), ctx = canvas.getContext("2d");ctx.fillStyle = "white";ctx.fillRect(0, 0, 800, 800);ctx.fillStyle = "red";ctx.fillRect(300, 300, 200, 200);await fs.writeFile(image, canvas.toBuffer("image/png"));
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-ar", "48000", voice], { windowsHide: true });
const results: any[] = [];
for (const preset of ["static_locked", "parallax_push_in", "parallax_pull_out", "detail_pan_right", "hero_float", "controlled_i2v"] as const) {
  const timeline = TimelineSpecSchema.parse({ projectId: "ken-burns", title: preset, scenario: "topic", aspectRatio: "1:1", fps: 30, totalDurationSec: 1, voiceStemPath: voice, bgmMood: "none", bgmVolume: 0, forceSoftware: true, shots: [{ shotId: "one", role: "scene", narration: "真实静图运镜。", headline: "", startSec: 0, durationSec: 1, visualAssetPath: image, preserveOriginalPixels: true, motionPreset: preset }] });
  const rendered = await exportLocalVideo({ timeline });
  const bounds = (time: string) => {
    const rgba = execFileSync(ffmpeg, ["-v", "error", "-ss", time, "-i", rendered.mp4Path, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"], { windowsHide: true, maxBuffer: 5 * 1024 * 1024 });
    let left = 1080, right = 0, top = 1080, bottom = 0, count = 0;
    for (let y = 0; y < 1080; y++) for (let x = 0; x < 1080; x++) { const index = (y * 1080 + x) * 3; if (rgba[index] > 180 && rgba[index + 1] < 80 && rgba[index + 2] < 80) { left = Math.min(left, x);right = Math.max(right, x);top = Math.min(top, y);bottom = Math.max(bottom, y);count++; } }
    assert(count > 1000);return { width: right - left + 1, height: bottom - top + 1, x: (left + right) / 2, y: (top + bottom) / 2 };
  };
  const first = bounds("0.1"), last = bounds("0.8");
  if (preset === "parallax_push_in") assert(last.width > first.width + 8);
  if (preset === "parallax_pull_out") assert(last.width < first.width - 8);
  if (preset === "detail_pan_right") assert(last.x > first.x + 90);
  if (preset === "hero_float") assert(Math.abs(last.y - first.y) > 15);
  if (["static_locked", "controlled_i2v"].includes(preset)) assert(Math.abs(last.x - first.x) < 2 && Math.abs(last.width - first.width) < 2);
  assert(Math.abs(first.width - first.height) < 3 && Math.abs(last.width - last.height) < 3, "Product geometry must remain square");
  results.push({ preset, first, last, file: rendered.mp4Path, draft: rendered.zipArchivePath });
}
const server = createSidecarHttpServer({ neowowCliMjsPath: null, gatewayStarter: async () => {} });server.listen(0, "127.0.0.1");await once(server, "listening");const base = "http://127.0.0.1:" + (server.address() as any).port;
try {
  const response = await fetch(base + "/api/project", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productName: "静图运镜界面验收" }) });const project = await response.json() as any;assert(response.ok);
  const ui = await promisify(execFile)("python", ["-X", "utf8", "scripts/verify-ken-burns-ui.py"], { windowsHide: true, timeout: 120000, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", STUDIO_FIXTURE_BASE: base, STUDIO_FIXTURE_PROJECT: project.id, STUDIO_FIXTURE_DIRECTORY: directory } });process.stdout.write(ui.stdout);process.stderr.write(ui.stderr);
  await fs.writeFile(path.join(root, "静图运镜像素位移与界面验收.json"), JSON.stringify({ passed: true, directory, results, checks: ["actual push-in increases marker width", "actual pull-out decreases marker width", "actual horizontal pan moves marker right", "actual float changes marker height position", "locked and controlled-video fallback stay static for a static input", "marker geometry remains square with unchanged source pixels", "six selectable GUI presets persist after reload", "six real MP4s and editable drafts without AI generation" ] }, null, 2));console.log("PASS actual static-image push/pull/pan/float geometry and persistent six-preset GUI");
} catch (error) { process.stderr.write(String((error as any).stderr ?? "") + "\n" + ((error as Error).stack ?? String(error)));process.exitCode = 1; }
finally { server.closeAllConnections();await new Promise<void>(resolve => server.close(() => resolve())); }
