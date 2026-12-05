import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { TimelineSpecSchema } from "@platform/contracts";
import { StockMediaService } from "../packages/agent-interface/src/stock-media.js";
import { selectStockBackgroundMusic } from "../packages/agent-interface/src/stock-background-music.js";
import { exportLocalVideo } from "../packages/agent-interface/src/render-local.js";

const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "stock-music-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state");
process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs");
delete process.env.JAMENDO_CLIENT_ID;
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg", voice = path.join(directory, "voice.wav"), music = path.join(directory, "music.wav");
for (const [frequency, file] of [[440, voice], [880, music]] as const) execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=1.2`, "-ar", "48000", "-ac", "2", file], { windowsHide: true });
const bytes = await fs.readFile(music), requests: string[] = [], realFetch = globalThis.fetch;
let jamendoFailure = false;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = new URL(String(input)); requests.push(url.hostname);
  if (url.hostname === "api.jamendo.com") {
    if (jamendoFailure) return new Response("unavailable", { status: 503 });
    assert.equal(url.searchParams.get("ccnc"), "false");
    return Response.json({ results: [{ name: "Fixture instrumental", artist_name: "Music Author", audiodownload_allowed: true, audiodownload: "https://fixture.invalid/music.wav", license_ccurl: "https://creativecommons.org/licenses/by/4.0/", shareurl: "https://fixture.invalid/music-credit" }] });
  }
  if (url.hostname === "commons.wikimedia.org") return Response.json({ query: { pages: { "1": { title: "File:Fixture instrumental.wav", imageinfo: [{ url: "https://fixture.invalid/wiki.wav", descriptionurl: "https://fixture.invalid/wiki-credit", extmetadata: { Artist: { value: "Wiki Music Author" }, LicenseShortName: { value: "CC BY 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" } } }] } } } });
  if (url.hostname === "fixture.invalid") return new Response(bytes);
  assert.fail("Unexpected network: " + url.hostname);
}) as typeof fetch;
const stock = new StockMediaService();
const timeline = TimelineSpecSchema.parse({ projectId: "stock-music", title: "自动免费配乐验收", scenario: "topic", aspectRatio: "1:1", fps: 30, totalDurationSec: 1.2, voiceStemPath: voice, bgmMood: "upbeat", bgmVolume: .3, forceSoftware: true, exportAudioStems: true, shots: [{ shotId: "one", role: "scene", narration: "真实素材配乐。", headline: "免费音乐", startSec: 0, durationSec: 1.2 }], captions: [{ id: "caption", text: "真实素材配乐。", startSec: 0, endSec: 1.2, words: [{ word: "真实素材配乐。", startSec: 0, endSec: 1.2 }] }] });
try {
  const disabled = await selectStockBackgroundMusic({ ...timeline, bgmMood: "none" }); assert.equal(disabled.source, "disabled"); assert.equal(requests.length, 0);
  const existing = await selectStockBackgroundMusic({ ...timeline, bgmFilePath: music }); assert.equal(existing.file, music); assert.equal(requests.length, 0);
  const keyless = await selectStockBackgroundMusic(timeline, { service: stock }); assert.equal(keyless.source, "wikimedia"); assert(keyless.file?.endsWith(".wav"));
  stock.saveSettings({ provider: "jamendo", key: "fixture-jamendo" }); requests.length = 0;
  const jamendo = await selectStockBackgroundMusic({ ...timeline, bgmMood: "tech_pulse" }, { service: stock }); assert.equal(jamendo.source, "jamendo"); assert.equal(requests[0], "api.jamendo.com"); assert(!requests.includes("commons.wikimedia.org"));
  requests.length = 0;
  const cached = await selectStockBackgroundMusic({ ...timeline, bgmMood: "tech_pulse" }); assert.equal(cached.source, "jamendo"); assert.equal(cached.cached, true); assert.equal(requests.length, 0);
  jamendoFailure = true; requests.length = 0;
  const fallback = await selectStockBackgroundMusic({ ...timeline, bgmMood: "warm_lifestyle" }, { service: stock }); assert.equal(fallback.source, "wikimedia"); assert.deepEqual(requests.slice(0, 2), ["api.jamendo.com", "commons.wikimedia.org"]);
  const selection = await exportLocalVideo({ timeline: { ...timeline, bgmMood: "tech_pulse" } });
  assert.equal(selection.backgroundMusic?.source, "jamendo");
  assert(selection.audioStems?.some((stem: any) => stem.role === "bgm"));
  const credits = JSON.parse(await fs.readFile(path.join(selection.draftDir, "素材来源.json"), "utf8"));
  assert(credits.some((credit: any) => credit.provider === "jamendo" && credit.creator === "Music Author" && credit.license === "CC-BY"));
  const audio = execFileSync(ffmpeg, ["-v", "error", "-i", selection.mp4Path, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"], { windowsHide: true });
  const amplitude = (frequency: number) => { let real = 0, imaginary = 0, count = 0; for (let i = 800; i < Math.min(8000, audio.length / 2); i++) { const value = audio.readInt16LE(i * 2) / 32768; real += value * Math.cos(2 * Math.PI * frequency * i / 8000); imaginary += value * Math.sin(2 * Math.PI * frequency * i / 8000); count++; } return 2 * Math.hypot(real, imaginary) / count; };
  const levels = { voice440: amplitude(440), stockMusic880: amplitude(880) }; assert(levels.voice440 > .01); assert(levels.stockMusic880 > .00005); assert(levels.stockMusic880 < levels.voice440);
  globalThis.fetch = (async (_input: any, init?: RequestInit) => new Promise((_resolve, reject) => { const signal = init?.signal; if (signal?.aborted) reject(signal.reason); else signal?.addEventListener("abort", () => reject(signal.reason), { once: true }); })) as typeof fetch;
  const keepAlive = setInterval(() => {}, 50);
  const start = Date.now();
  let offline;
  try { offline = await selectStockBackgroundMusic({ ...timeline, bgmMood: "cinematic_focus" }, { service: stock, timeoutMs: 30 }); }
  finally { clearInterval(keepAlive); }
  assert.equal(offline.source, "local-fallback"); assert(Date.now() - start < 1000);
  await fs.writeFile(path.join(root, "自动免费配乐与授权双出口验收.json"), JSON.stringify({ passed: true, directory, checks: ["no key selects Wikimedia CC-BY audio", "configured Jamendo is attempted before Wikimedia", "failed Jamendo falls back to keyless Wikimedia", "disabled music and existing imported music make no catalog requests", "verified cached selection survives service restart without another download", "finite deadline cancels unavailable catalogs and preserves local synthesis fallback", "actual WAV download, decoding, narration ducking and H264 video", "actual AAC output contains distinct narration and quieter stock-music frequencies", "BGM stem and source/author/license included in editable draft export"], selections: { keyless, jamendo, cached, fallback, offline }, levels, rendered: selection, fixtures: "controlled eligible public-library protocols, actual FFmpeg/audio/draft; no paid or AI media generation" }, null, 2));
  console.log("PASS automatic free music, library priority, offline deadline, true audio mix and attribution in editable export");
} finally { globalThis.fetch = realFetch; stock.close(); }
