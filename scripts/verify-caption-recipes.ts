import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { TimelineSpecSchema, STYLE_RECIPES, StyleRecipeSchema } from "@platform/contracts";
import { exportLocalVideo } from "../packages/agent-interface/src/render-local.js";
import { captionEvents } from "../packages/core-renderer/src/caption-events.js";

const output = path.resolve("实片验收/功能对齐验收");
await fs.mkdir(output, { recursive: true });
const directory=await fs.mkdtemp(path.join(output,"caption-validation-"));process.env.STUDIO_STATE_ROOT=path.join(directory,"state");
const voice = path.join(directory, "fixture-voice.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "pcm_s16le", voice], { windowsHide: true });
const base = TimelineSpecSchema.parse({
  projectId: "caption-regression", title: "字幕配方验收", scenario: "topic", aspectRatio: "1:1",
  fps: 30, totalDurationSec: 2, voiceStemPath: voice, bgmMood: "none", bgmVolume: 0,
  shots: [{ shotId: "intro", role: "hook", headline: "中文与特殊字符", narration: "你好世界，Hello world！", startSec: 0, durationSec: 2 }],
  captions: [{ id: "c1", text: "你好世界，Hello world！", startSec: 0, endSec: 2,
    words: [{ word: "你好世界，", startSec: 0, endSec: 1 }, { word: "Hello world！", startSec: 1, endSec: 2 }] }],
});
assert.throws(() => StyleRecipeSchema.parse({ version: 1, name: "bad", style: STYLE_RECIPES[0].style, execute: "bad" }));
const rapid = captionEvents({ ...base, captionMode: "rapid" });
assert.equal(rapid.length, 2);
assert.ok(rapid[0].includes("你好世界，"));
const karaoke = captionEvents({ ...base, captionMode: "karaoke" }).join("\n");
assert.ok(karaoke.includes("{\\kf"));
assert.ok(karaoke.includes("Hello"));
const results = [];
for (const recipe of STYLE_RECIPES) {
  const result = await exportLocalVideo({ timeline: { ...base, ...recipe.style }, outputRootDir: directory });
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", result.mp4Path], { encoding: "utf8" }));
  assert.equal(probe.streams[0].width, 1080);
  assert.equal(probe.streams[0].height, 1080);
  assert.equal(Number(probe.format.duration), 2);
  const frame = path.join(path.dirname(result.mp4Path), "preview.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "0.8", "-i", result.mp4Path, "-frames:v", "1", frame], { windowsHide: true });
  results.push({ recipe: recipe.name, ...result, frame });
}
const images = await Promise.all(results.map(result => fs.readFile(result.frame)));
assert.equal(new Set(images.map(value => value.toString("base64"))).size, 4, "Four styles must produce distinct pixels");
await fs.writeFile(path.join(output, "字幕配方验收.json"), JSON.stringify({ passed: true, recipes: results }, null, 2));
console.log("PASS four rendered subtitle styles, timed karaoke, rapid phrase boundaries, recipe validation and draft exports");

