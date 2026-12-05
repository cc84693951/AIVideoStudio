import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { buildGatewayApp } from "../packages/cloud-gateway/src/server.js";
import { CreditBillingLedger } from "../packages/cloud-gateway/src/ledger-service.js";
import { UpstreamModelRouter } from "../packages/cloud-gateway/src/router-service.js";
import { loadGatewayConfig } from "../packages/cloud-gateway/src/config.js";
import { CameraSettingsSchema, visualPrompt } from "@platform/contracts";
import { createDeliveryAsset } from "../packages/agent-interface/src/delivery-assets.js";

const root = path.resolve("实片验收/功能对齐验收");
const directory = await fs.mkdtemp(path.join(root, "settings-"));
const provider = http.createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ data: [{ id: "fixture-script", owned_by: "fixture" }] }));
});
await new Promise<void>(resolve => provider.listen(0, "127.0.0.1", resolve));
const address = provider.address() as { port: number };
const endpoint = "http://127.0.0.1:" + address.port + "/v1";
const config = loadGatewayConfig({ stateDir: directory, localOpenAiApiKey: "fixture-secret", neowowAllowPaidDispatch: false });
const {app:gateway} = buildGatewayApp(new CreditBillingLedger(), new UpstreamModelRouter(new CreditBillingLedger(), config));
try {
  const changed = await gateway.inject({ method: "POST", url: "/v1/settings/models", payload: {
    localOpenAiBaseUrl: endpoint, localFastScriptModel: "fixture-script", localDefaultScriptModel: "fixture-script",
    localOpenAiApiKey: "fixture-secret-new",
  } });
  assert.equal(changed.statusCode, 200);
  assert.equal(changed.body.includes("fixture-secret"), false);
  const test = await gateway.inject({ method: "POST", url: "/v1/settings/models/test" });
  assert.equal(test.statusCode, 200);
  assert.equal(test.json().models[0].id, "fixture-script");
  const restored = loadGatewayConfig({ stateDir: directory });
  assert.equal(restored.localOpenAiBaseUrl, endpoint);
  assert.equal(restored.localOpenAiApiKey, "fixture-secret-new");
  const changeEndpoint = await gateway.inject({ method:"POST",url:"/v1/settings/models",payload:{
    localOpenAiBaseUrl:"http://127.0.0.1:11434/v1",localFastScriptModel:"local",localDefaultScriptModel:"local",
  }});
  assert.equal(changeEndpoint.json().hasKey, false);
  assert.throws(() => CameraSettingsSchema.parse({ presets: ["push", "pull"] }));
  assert.throws(() => CameraSettingsSchema.parse({ presets: ["locked", "orbit"] }));
  const camera = CameraSettingsSchema.parse({ presets: ["orbit", "push"], strength: "strong" });
  const prompt = visualPrompt("产品展示", camera, "studio", true);
  assert.ok(prompt.includes("Orbit around") && prompt.includes("Dolly in") && prompt.includes("No internal cuts"));
  process.env.STUDIO_EXPORT_ROOT = path.resolve("实片验收/桌面工作台_0.2.0/界面导出");
  const source = path.join(process.env.STUDIO_EXPORT_ROOT, "commerce-BAc62H/video-9x16.mp4");
  const assets = [];
  for (const kind of ["cover", "contact-sheet", "gif"]) {
    const result = await createDeliveryAsset({ source, kind, title: "参数：80% [实测] \\中文", time: 1 });
    assert.ok((await fs.stat(result.file)).size > 100);
    assets.push({ kind, file: result.file });
  }
  await fs.writeFile(path.join(root, "模型设置与交付素材验收.json"),
    JSON.stringify({ passed: true, cameraConflictChecks: true, settingsPersistence: true, assets }, null, 2));
  console.log("PASS model settings, masked secrets, connection, restart, credential boundary, camera conflicts, cover special characters, contact sheet and GIF");
} finally {
  await gateway.close();
  await new Promise<void>(resolve => provider.close(() => resolve()));
}

