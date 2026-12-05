import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { TimelineSpecSchema } from "@platform/contracts";
import { StockMediaService } from "../packages/agent-interface/src/stock-media.js";
import { searchLocalLibrary } from "../packages/agent-interface/src/local-library.js";
import { projectLibraryFiles } from "../packages/agent-interface/src/local-library.js";
import { searchKeyedStock } from "../packages/agent-interface/src/stock-providers.js";
import { invokeAgentCompatibility } from "../packages/agent-interface/src/agent-compat.js";
import { createSidecarHttpServer } from "../packages/agent-interface/src/sidecar-server.js";

const root = path.resolve("实片验收/功能对齐验收");
const directory = await fs.mkdtemp(path.join(root, "stock-auto-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state");
process.env.STUDIO_EXPORT_ROOT = path.join(directory, "outputs");
for (const key of ["PIXABAY_API_KEY", "PEXELS_API_KEY", "COVERR_API_KEY", "JAMENDO_CLIENT_ID", "FREESOUND_API_KEY"]) delete process.env[key];
const ffmpeg = process.env.FFMPEG_BIN ?? "ffmpeg", ffprobe = process.env.FFPROBE_BIN ?? "ffprobe";
const webm = path.join(directory, "fixture.webm");
execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=purple:s=120x180:r=12:d=0.3", "-c:v", "libvpx-vp9", "-threads", "1", webm], { windowsHide: true });
const videoBytes = await fs.readFile(webm), picture = path.resolve("packages/desktop-app/src/media/pocket.png"), pictureBytes = await fs.readFile(picture);
const realFetch = globalThis.fetch, requests: { host: string; type: string; query: string }[] = [];
let failOpenverse = false;
const metadata = { LicenseShortName: { value: "CC BY 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" }, Artist: { value: "Fixture Author" } };
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.hostname === "api.openverse.org") {
    if (failOpenverse) return new Response("unavailable", { status: 503 });
    const query = url.searchParams.get("q") ?? "";
    requests.push({ host: url.hostname, type: "image", query });
    return Response.json({ results: query.includes("empty") ? [] : [
      { title: "landscape", creator: "Other Author", license: "by", license_url: metadata.LicenseUrl.value, foreign_landing_url: "https://fixture.invalid/credit/landscape", width: 1600, height: 900, url: "https://fixture.invalid/landscape.png" },
      { title: "portrait", creator: "Fixture Author", license: "by", license_url: metadata.LicenseUrl.value, foreign_landing_url: "https://fixture.invalid/credit/portrait", width: 900, height: 1600, url: "https://fixture.invalid/portrait.png" },
    ].filter(item => !url.searchParams.get("creator") || item.creator === url.searchParams.get("creator")) });
  }
  if (url.hostname === "commons.wikimedia.org") {
    const query = url.searchParams.get("gsrsearch") ?? "", isVideo = url.searchParams.get("prop") === "videoinfo";
    requests.push({ host: url.hostname, type: isVideo ? "video" : "image", query });
    const empty = query.includes("empty") || (isVideo && query.includes("image-only"));
    if (!isVideo) return Response.json({ query: { pages: empty ? {} : { "1": { title: "File:Commons portrait.png", imageinfo: [{ url: "https://fixture.invalid/wiki.png", descriptionurl: "https://fixture.invalid/wiki-credit", width: 900, height: 1600, extmetadata: metadata }] } } } });
    assert(url.searchParams.get("viprop")?.includes("derivatives"));
    return Response.json({ query: { pages: empty ? {} : Object.fromEntries([1, 2, 3].map(n => [String(n), {
      title: "File:Stock " + n + ".webm", videoinfo: [{ url: "https://fixture.invalid/original4k.webm", width: 3840, height: 2160, descriptionurl: "https://fixture.invalid/video-credit/" + n, extmetadata: { ...metadata, Artist: { value: n === 2 ? "Unrelated Author" : "Fixture Author" } },
        derivatives: [
          { src: "https://fixture.invalid/rejected1080.webm", type: "video/webm", width: 1920, height: 1080 },
          { src: "https://fixture.invalid/low-" + n + ".webm", type: "video/webm", width: 480, height: 270 },
          { src: "https://fixture.invalid/" + (query.includes("broken") ? "broken-" : "video-") + n + ".webm", type: "video/webm; codecs=vp9", width: 1280, height: 720 },
        ],
      }],
    }])) } });
  }
  if (url.hostname === "fixture.invalid") {
    assert(!url.pathname.includes("1080") && !url.pathname.includes("original4k"));
    if (url.pathname.includes("broken")) return new Response("missing", { status: 404 });
    return new Response(url.pathname.endsWith(".webm") ? videoBytes : pictureBytes);
  }
  assert(["127.0.0.1", "localhost"].includes(url.hostname), "Unexpected network target: " + url.hostname);
  return realFetch(input, init);
}) as typeof fetch;
const stock = new StockMediaService();
const shot = (shotId: string, query: string, extra = {}) => ({ shotId, stockQuery: query, narration: "素材验证", headline: query, role: "scene", startSec: 0, durationSec: 1, preserveOriginalPixels: false, ...extra });
const timeline = (shots: any[], scenario = "commerce") => TimelineSpecSchema.parse({ projectId: "stock-fixture", title: "免费素材验收", scenario, aspectRatio: "9:16", fps: 30, totalDurationSec: shots.length, shots: shots.map((s, i) => ({ ...s, startSec: i })) });
let server: ReturnType<typeof createSidecarHttpServer> | undefined;
try {
  assert.deepEqual(stock.status().filter(item => item.configured).map(item => item.id), ["openverse", "wikimedia"]);
  const aggregate = await stock.searchAll({ query: "stock", type: "image", limit: 1 });
  assert.equal(aggregate.results[0].title, "portrait"); assert.equal(aggregate.results.length, 1);
  failOpenverse = true;
  const partial = await stock.searchAll({ query: "stock", type: "image" });
  assert.equal(partial.results.length, 1); assert.equal(partial.errors[0].provider, "openverse");
  failOpenverse = false;
  const videos = await stock.search({ provider: "all", query: "stock", type: "video" });
  assert(videos.every(item => item.width === 1280 && item.height === 720 && /video-/.test(item.url)));
  const original = timeline([shot("protected", "must-not-search", { preserveOriginalPixels: true, visualAssetPath: picture }), shot("existing", "must-not-search", { visualAssetPath: picture }), shot("v1", "stock"), shot("v2", "stock"), shot("image", "image-only"), shot("broken", "broken"), shot("empty", "empty")]);
  const filled = await stock.fillTimeline({ timeline: original, useLocal: false });
  assert.equal(filled.assignments[0].note, "保留商品原图"); assert.equal(filled.assignments[1].note, "保留已有素材");
  assert(!requests.some(item => item.query.includes("must-not-search")));
  for (const index of [2, 3]) {
    const file = filled.assignments[index].file!;
    const probe = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "json", file], { encoding: "utf8", windowsHide: true }));
    assert.equal(probe.streams[0].codec_name, "h264");
    const credit = JSON.parse(await fs.readFile(path.join(path.dirname(file), "attribution.json"), "utf8"));
    assert.equal(credit.creator, "Fixture Author"); assert.equal(credit.provider, "wikimedia");
  }
  assert.notEqual(filled.assignments[2].file, filled.assignments[3].file);
  const credits = await Promise.all([2, 3].map(async i => JSON.parse(await fs.readFile(path.join(path.dirname(filled.assignments[i].file!), "attribution.json"), "utf8"))));
  assert.notEqual(credits[0].url, credits[1].url);
  assert.match(credits[1].url, /video-3\.webm$/, "Same-author alternative must beat the preceding unrelated author");
  assert(filled.assignments[4].file?.endsWith(".png")); assert(filled.assignments[5].file?.endsWith(".png")); assert(!filled.assignments[6].file);
  const localDirectory = path.join(directory, "local"); await fs.mkdir(localDirectory);
  const localImage = path.join(localDirectory, "local.png"), localVideo = path.join(localDirectory, "local.webm");
  await fs.copyFile(picture, localImage); await fs.copyFile(webm, localVideo);
  await searchLocalLibrary({ lane: "commerce", directory: localDirectory });
  const beforeLocal = requests.length;
  const localFilled = await stock.fillTimeline({ timeline: timeline([shot("local1", "local"), shot("local2", "local")]) });
  assert.deepEqual(localFilled.assignments.map(item => item.file), [localVideo, localImage]); assert.equal(requests.length, beforeLocal);
  assert.equal((await searchLocalLibrary({ lane: "topic" })).files.length, 0);
  const licenseUrls = ["by", "by-sa", "by-nd", "by-nc", "by-nc-sa"].map(type => "https://creativecommons.org/licenses/" + type + "/4.0/");
  const music = await searchKeyedStock({ provider: "jamendo", query: "music", type: "audio" }, "fixture", (async () => Response.json({ results: licenseUrls.map(license_ccurl => ({ audiodownload_allowed: true, audiodownload: "https://fixture.invalid/music.mp3", license_ccurl })) })) as typeof fetch);
  assert.equal(music.length, 1); assert.equal(music[0].license, "CC-BY");
  const calls: any[] = [];
  await invokeAgentCompatibility("clipforge_compose", { projectId: "fixture", footage: "auto" }, async input => { calls.push(input); return {}; });
  assert.deepEqual(calls[0].body, { preferredType: "auto", provider: "all" });
  server = createSidecarHttpServer({ neowowCliMjsPath: null }); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = "http://127.0.0.1:" + (server.address() as any).port;
  const api = async (route: string, body?: any, method = body ? "POST" : "GET") => {
    const response = await realFetch(base + route, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const result = await response.json() as any; assert(response.ok, JSON.stringify(result)); return result;
  };
  assert((await api("/api/stock/search?source=all&type=video&q=stock&limit=1")).results.length === 1);
  assert((await api("/v1/stock/search", { provider: "all", type: "video", query: "stock" })).length === 3);
  const poolProject = await api("/api/project", { productName: "项目上传素材优先" });
  const upload = await api("/api/project/" + poolProject.id + "/materials", { file: webm, name: "stock.webm" });
  const poolTimeline = { ...timeline([shot("pool", "stock")]), projectId: poolProject.id };
  const beforePool = requests.length, poolFilled = await stock.fillTimeline({ timeline: poolTimeline });
  assert.equal(poolFilled.assignments[0].file, upload.materials[0].filePath); assert.equal(requests.length, beforePool);
  assert.equal((await projectLibraryFiles("topic", poolProject.id)).length, 0);
  assert.equal((await projectLibraryFiles("commerce", "other-project")).length, 0);
  const project = await api("/api/project", { productName: "免费素材界面验收" });
  await api("/api/project/" + project.id, { snapshot: { ...project.snapshot, timelineOverride: { ...timeline([shot("ui-shot", "stock")]), projectId: project.id }, edits: {} } }, "PATCH");
  const ui = await promisify(execFile)("python", ["-X", "utf8", "scripts/verify-stock-autofill-ui.py"], { windowsHide: true, timeout: 180000, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", STUDIO_FIXTURE_BASE: base, STUDIO_FIXTURE_PROJECT: project.id, STUDIO_FIXTURE_DIRECTORY: directory } });
  process.stdout.write(ui.stdout); process.stderr.write(ui.stderr);
  await fs.writeFile(path.join(root, "免费视频优先与聚合配图验收.json"), JSON.stringify({ passed: true, directory, checks: ["keyless providers work with no keys", "aggregate respects type, portrait preference and limit", "one unavailable source retains other results and reports failure", "Wikimedia reads official videoinfo derivatives and selects <=720p WebM", "actual WebM download is transcoded to H264 MP4", "preserved product and existing visuals are not searched or overwritten", "automatic shot footage prefers video, falls back to images for empty or broken video", "author/source continuity, URL dedup and retained attribution", "local video then local image are preferred before network, with lane isolation", "all unavailable keeps the title-card fallback", "Jamendo accepts BY only and rejects SA, ND and NC", "MCP/CLI auto propagates to the same aggregate service", "actual GUI aggregate search, automatic fill, save and reload"], requests, assignments: filled.assignments, fixtures: "controlled catalog and media responses, actual FFmpeg and browser; no external AI or paid task" }, null, 2));
  console.log("PASS keyless aggregate, video-first stock fill, actual transcode, local priority, original protection, fallback, attribution and UI");
} catch (error) {
  process.stderr.write((error as any).stderr ?? (error as Error).stack ?? String(error)); process.exitCode = 1;
} finally {
  globalThis.fetch = realFetch; stock.close();
  if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); }
}
