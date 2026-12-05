import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";

const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "brand-ab-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state"); process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs"); delete process.env.JAMENDO_CLIENT_ID;
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg", ffprobe = process.env.FFPROBE_BIN ?? "ffprobe", voice = path.join(directory, "voice.wav"), music = path.join(directory, "music.wav"), logo = path.join(directory, "logo.png");
for (const [frequency, file] of [[440, voice], [880, music]] as const) execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=1.2`, "-ar", "48000", "-ac", "2", file], { windowsHide: true });
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:s=120x80", "-frames:v", "1", logo], { windowsHide: true });
const bytes = await fs.readFile(music), realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = new URL(String(input));
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return realFetch(input, init);
  if (url.hostname === "commons.wikimedia.org") return Response.json({ query: { pages: { "1": { title: "File:Fixture music.wav", imageinfo: [{ url: "https://fixture.invalid/music.wav", descriptionurl: "https://fixture.invalid/credit", extmetadata: { Artist: { value: "Fixture Music Author" }, LicenseShortName: { value: "CC BY 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" } } }] } } } });
  if (url.hostname === "fixture.invalid") return new Response(bytes);
  throw new Error("Unexpected network target: " + url.hostname);
}) as typeof fetch;
const server = createSidecarHttpServer({ neowowCliMjsPath: null }); server.listen(0, "127.0.0.1"); await once(server, "listening");
const base = "http://127.0.0.1:" + (server.address() as any).port;
async function api(route: string, body?: any, method = body ? "POST" : "GET") { const response = await realFetch(base + route, { method, headers: { Connection: "close", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); const data = await response.json() as any; assert(response.ok, JSON.stringify(data)); return data; }
try {
  const project = await api("/api/examples/camera-detail/create", {}), snapshot = project.snapshot;
  snapshot.aspect = "1:1"; snapshot.timelineOverride.aspectRatio = "1:1"; snapshot.timelineOverride.shots = snapshot.timelineOverride.shots.slice(0, 1);
  Object.assign(snapshot.timelineOverride.shots[0], { durationSec: 1.2, narration: "查看商品真实细节。" }); snapshot.timelineOverride.totalDurationSec = 1.2;
  snapshot.timelineOverride.overlays = []; snapshot.stems.voiceStemPath = voice; snapshot.style.bgmMood = "none"; snapshot.volume = 0;
  await api("/api/project/" + project.id, { snapshot }, "PATCH");
  const ui = await promisify(execFile)("python", ["-X", "utf8", "scripts/verify-brand-ab-ui.py"], { windowsHide: true, timeout: 120000, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", STUDIO_FIXTURE_BASE: base, STUDIO_FIXTURE_PROJECT: project.id, STUDIO_FIXTURE_DIRECTORY: directory, STUDIO_FIXTURE_LOGO: logo } });
  process.stdout.write(ui.stdout); process.stderr.write(ui.stderr);
  let jobs: any[] = []; const end = Date.now() + 180000;
  while (Date.now() < end) { jobs = await api("/v1/batch"); if (jobs.some(item => ["failed", "interrupted"].includes(item.status))) throw new Error(JSON.stringify(jobs)); if (jobs.length === 4 && jobs.every(item => item.status === "succeeded")) break; await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(jobs.length, 4); assert(jobs.every(item => item.status === "succeeded"));
  const presets = new Set(), moods = new Set(), hashes = new Set(), outputs = [];
  for (const job of jobs) {
    const result = job.result, timeline = JSON.parse(await fs.readFile(result.timelinePath, "utf8")); presets.add(timeline.captionPreset); moods.add(timeline.bgmMood);
    const mark = timeline.overlays.find((item: any) => item.id === "studio-brand"); assert.equal(mark.text, "品牌：A [测试]"); assert.deepEqual(mark.colorRgb, [18 / 255, 171 / 255, 52 / 255]);
    assert.equal(timeline.overlays.find((item: any) => item.id === "studio-brand-outro").text, "查看商品真实细节");
    assert.equal(result.backgroundMusic.source, "wikimedia");
    const media = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", result.mp4Path], { encoding: "utf8", windowsHide: true })); assert.equal(media.streams[0].width, 1080); assert.equal(media.streams[0].height, 1080); assert(media.streams.some((item: any) => item.codec_type === "audio"));
    const frame = execFileSync(ffmpeg, ["-v", "error", "-ss", "0.7", "-i", result.mp4Path, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1"], { windowsHide: true, maxBuffer: 10 * 1024 * 1024 }); hashes.add(createHash("sha256").update(frame).digest("hex"));
    const patch = execFileSync(ffmpeg, ["-v", "error", "-ss", "0.7", "-i", result.mp4Path, "-vf", "crop=10:10:980:65", "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"], { windowsHide: true });
    assert(patch[0] > 180 && patch[0] > patch[1] + 100 && patch[0] > patch[2] + 100, "Logo must be visible in the actual MP4");
    const draft = JSON.parse(await fs.readFile(path.join(result.draftDir, "draft_content.json"), "utf8")); assert(draft.tracks.some((track: any) => track.name === "品牌标识")); assert(draft.tracks.some((track: any) => track.name === "品牌片尾")); assert((await fs.stat(result.zipArchivePath)).size > 1000);
    outputs.push({ variantId: timeline.variantId, preset: timeline.captionPreset, mood: timeline.bgmMood, mp4Path: result.mp4Path, zipArchivePath: result.zipArchivePath });
  }
  assert.equal(presets.size, 4); assert.equal(moods.size, 4); assert.equal(hashes.size, 4);
  await fs.writeFile(path.join(root, "品牌持久化与四版本实片验收.json"), JSON.stringify({ passed: true, directory, outputs, checks: ["actual GUI edits brand text, color, local logo and outro then survives reload", "2 and 4 version selection", "GUI creates exactly four background jobs", "four real MP4s have distinct subtitle pixels and music recipes", "all MP4s contain visible logo and audio", "brand text color and outro persist in exported timelines", "editable brand text tracks and four draft ZIPs", "free CC music attribution retained; no script, AI media or paid regeneration"] }, null, 2));
  console.log("PASS persisted brand UI and four actual subtitle/music variants with logo, audio and editable draft exports");
} catch (error) { process.stderr.write(String((error as any).stderr ?? "") + "\n" + ((error as Error).stack ?? String(error)) + "\n" + String((error as any).cause?.code ?? "")); process.exitCode = 1; }
finally { globalThis.fetch = realFetch; server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
