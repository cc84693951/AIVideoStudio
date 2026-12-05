import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { mediaConnection, MediaProviderClient } from "../packages/agent-interface/src/media-provider.js";
import { assertScriptModel } from "@platform/contracts";
const root = path.resolve("实片验收/功能对齐验收"), realFetch = globalThis.fetch, requests: string[] = [];
globalThis.fetch = (async (input: any) => {
  const url = new URL(String(input)); assert.equal(url.hostname, "gen.pollinations.ai");
  assert(["/image/models", "/v1/models"].includes(url.pathname)); requests.push(url.pathname);
  return Response.json({ data: [{ id: "fixture/image-model", type: "image" }] });
}) as typeof fetch;
try {
  for (const baseUrl of ["https://gen.pollinations.ai", "https://gen.pollinations.ai/v1"]) {
    const connection = mediaConnection({ provider: "pollinations", baseUrl, apiKey: "" });
    assert.equal(connection.baseUrl, baseUrl, "Saved task destination identity must not change");
    const catalog = await new MediaProviderClient(connection).models("image"); assert.equal(catalog.models.length, 1);
    await assert.rejects(() => new MediaProviderClient(connection).prepare({ model: "fixture/image-model", prompt: "fixture" }, "image"), /API Key/);
    await assert.rejects(() => new MediaProviderClient({ ...connection, apiKey: "pk_fixture" }).prepare({ model: "fixture/image-model", prompt: "fixture" }, "image"), /sk_/);
    const plan = await new MediaProviderClient({ ...connection, apiKey: "sk_fixture" }).prepare({ model: "fixture/image-model", prompt: "fixture" }, "image");
    assert.equal(new URL(baseUrl + plan.endpoint).pathname, "/v1/images/generations");
  }
  assert.throws(() => assertScriptModel("https://gen.pollinations.ai/v1", "fixture/text", "pk_fixture"), /sk_/);
  assert.deepEqual(requests, ["/image/models", "/v1/models"]);
  await fs.writeFile(path.join(root, "Pollinations目录与生成鉴权边界验收.json"), JSON.stringify({ passed: true, checks: ["model catalogs remain public without key", "OpenAI-compatible JSON image generation rejects missing key before network/task creation", "official app pk_ key is rejected for image and text before generation", "secret sk_ supports generation planning", "root and /v1 addresses produce the same correct single-v1 generation path", "saved destination and task identity preserved", "no actual image, text or video generation"], requests, scope: "controlled catalog responses and local request planning; no generation" }, null, 2));
  console.log("PASS Pollinations public catalogs, generation auth guards, endpoint paths and saved task identity");
} finally { globalThis.fetch = realFetch; }
