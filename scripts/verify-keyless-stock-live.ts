import { configureNetworkProxy } from "../packages/agent-interface/src/network-proxy.js";
import { StockMediaService } from "../packages/agent-interface/src/stock-media.js";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

configureNetworkProxy();
const root = path.resolve("实片验收/功能对齐验收"), directory = await fs.mkdtemp(path.join(root, "keyless-live-"));
process.env.STUDIO_STATE_ROOT = path.join(directory, "state");
const stock = new StockMediaService();
const checks: any[] = [];
try {
  for (const request of [{ provider: "openverse", type: "image", query: "coffee cup" }, { provider: "wikimedia", type: "video", query: "coffee" }]) {
    try {
      const results = await stock.search(request);
      assert(results.length, request.provider + " returned no eligible stock");
      if (request.type === "video") {
        const downloaded = await stock.download({ id: results[0].id });
        const media = JSON.parse(execFileSync(process.env.FFPROBE_BIN ?? "ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration", "-of", "json", downloaded.file], { encoding: "utf8", windowsHide: true }));
        const video = media.streams.find((s: any) => s.codec_type === "video");
        assert.equal(video.codec_name, "h264"); assert(Math.min(video.width, video.height) <= 720);
        checks.push({ ...request, passed: true, count: results.length, file: downloaded.file, sourceUrl: downloaded.sourceUrl, creator: downloaded.creator, license: downloaded.license, licenseUrl: downloaded.licenseUrl, media });
      } else checks.push({ ...request, passed: true, count: results.length, firstSourceUrl: results[0].sourceUrl });
      console.log("PASS live " + request.provider + " " + request.type);
    } catch (error) { checks.push({ ...request, passed: false, error: (error as Error).message }); console.log("UNAVAILABLE live " + request.provider + ": " + (error as Error).message); }
  }
  const passed = checks.every(item => item.passed);
  await fs.writeFile(path.join(root, "免Key公网搜索与真实视频下载验收.json"), JSON.stringify({ passed, directory, checkedAt: new Date().toISOString(), checks, tlsVerificationEnabled: process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0", scope: "actual public catalogs and one CC video, no key and no AI generation; existing Windows proxy read without changing settings" }, null, 2));
  if (!passed) process.exitCode = 1;
} finally { stock.close(); }
