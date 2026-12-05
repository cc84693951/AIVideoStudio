import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { BatchRenderer } from "../packages/agent-interface/src/batch-render.js";
import { TimelineSpecSchema } from "@platform/contracts";

const root = path.resolve("实片验收/功能对齐验收");
const queueDir = await fs.mkdtemp(path.join(root, "queue-"));
process.env.STUDIO_EXPORT_ROOT = path.join(queueDir, "outputs");
const timeline = TimelineSpecSchema.parse({
  projectId: "queue-check", title: "队列恢复验收", scenario: "topic", aspectRatio: "1:1",
  totalDurationSec: 1, voiceStemPath: path.join(root, "fixture-voice.wav"), bgmMood: "none", bgmVolume: 0,
  shots: [{ shotId: "s1", role: "hook", narration: "队列验收", headline: "本地合成", startSec: 0, durationSec: 1 }],
});
let queue = new BatchRenderer(queueDir);
const requestId=randomUUID();
const request = {requestId, items: [
  { timeline },
  { timeline: { ...timeline, title: "失败任务验收", voiceStemPath: path.join(root, "missing.wav") } },
  { timeline: { ...timeline, title: "取消验收" } },
] };
const jobs=queue.add(request);
queue.add(request);
assert.equal(queue.list().length,3,"Repeated batch requests must not create extra jobs");
assert.throws(()=>queue.add({...request,items:[{timeline}]}));
const cancelled = jobs.find(item => item.title === "取消验收")!;
queue.update({ id: cancelled.id, action: "cancel" });
const deadline = Date.now() + 90_000;
while (queue.list().some(item => ["pending", "running"].includes(item.status))) {
  assert.ok(Date.now() < deadline, "Queue did not finish");
  await new Promise(resolve => setTimeout(resolve, 250));
}
const final = queue.list();
assert.equal(final.find(item => item.title === "队列恢复验收")?.status, "succeeded");
assert.equal(final.find(item => item.title === "失败任务验收")?.status, "failed");
assert.equal(final.find(item => item.title === "取消验收")?.status, "cancelled");
queue.close();
queue = new BatchRenderer(queueDir);
assert.deepEqual(queue.list(), final, "Queue must survive process restart");
queue.close();
await fs.writeFile(path.join(root, "批量队列验收.json"), JSON.stringify({ passed: true, jobs: final }, null, 2));
console.log("PASS serial rendering, durable completion, failure isolation and pending cancellation");

