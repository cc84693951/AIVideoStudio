import assert from "node:assert/strict";
import { buildGatewayApp } from "@platform/cloud-gateway";

async function main() {
  const { app, ledger, router } = buildGatewayApp();
  ledger.seedAccount({
    id: "acc_demo_001",
    licenseKey: "STUDIO-PRO-2026-DEMO",
    initialPoints: 5000,
  });

  // 0. Record Neowow balance BEFORE any test call
  const beforeProfile = await router.neowowProvider.whoami();
  console.log(`[1/5] Neowow live account verified: ${beforeProfile.nickname} | points=${beforeProfile.points}`);

  // 1. Unified catalog (Local 127.0.0.1:3000/v1 + Live Neowow CLI)
  const catRes = await app.inject({ method: "GET", url: "/v1/models/catalog" });
  assert.equal(catRes.statusCode, 200);
  const cat = catRes.json();
  assert.ok(Array.isArray(cat.localGatewayModels));
  assert.ok(cat.localGatewayModels.some((m: { id: string }) => m.id === "gpt-6"));
  assert.ok(cat.localGatewayModels.some((m: { id: string }) => m.id === "gpt-image-2.6"));
  assert.ok(cat.neowowCatalog.videoUniversalModels.some((m: { id: string }) => m.id === "neo-video-2-0"));
  console.log(
    `[2/5] Unified catalog OK: ${cat.localGatewayModels.length} local models + ${cat.neowowCatalog.videoUniversalModels.length} Neowow universal video models`
  );

  // 2. Live script generation via Local Gateway (`http://127.0.0.1:3000/v1/chat/completions`)
  const scriptRes = await app.inject({
    method: "POST",
    url: "/v1/llm/script",
    payload: {
      scenario: "commerce",
      modelId: "gpt-6-mini",
      productOrTopicName: "DJI Osmo Pocket 4",
      coreFacts: ["1英寸CMOS", "4K 240帧", "内置107GB", "3199元"],
      targetDurationSec: 15,
    },
  });
  assert.equal(scriptRes.statusCode, 200, scriptRes.body);
  const scriptJson = scriptRes.json();
  assert.equal(scriptJson.provider, "local-openai");
  assert.ok(scriptJson.goldenHook?.headline);
  console.log(`[3/5] Live local LLM script OK (${scriptJson.modelUsed}): "${scriptJson.goldenHook.headline}"`);

  // 3. Live Neowow `--dry-run` video quote (`neo-video-2-0`, 720p, 5s)
  const quoteRes = await app.inject({
    method: "POST",
    url: "/v1/billing/quote",
    payload: {
      accountId: "acc_demo_001",
      deviceFingerprint: "hw_verify_01",
      provider: "neowow",
      kind: "video_i2v",
      modelId: "neo-video-2-0",
      aspectRatio: "9:16",
      resolution: "720p",
      durationSec: 5,
      prompt: "商品主体严格保真，柔和商业推镜，禁止水印与文字",
    },
  });
  assert.equal(quoteRes.statusCode, 200, quoteRes.body);
  const quoteJson = quoteRes.json();
  assert.equal(quoteJson.pricingSource, "neowow_live_dry_run");
  assert.ok(quoteJson.estimatedPoints > 0);
  console.log(
    `[4/5] Live Neowow --dry-run quote OK: model=${quoteJson.modelDisplayName} (${quoteJson.modelId}) | estimatedPoints=${quoteJson.estimatedPoints} | breakdown="${quoteJson.breakdown}"`
  );

  // 4. Verify Paid Firewall blocks actual spending while `NEOWOW_ALLOW_PAID_DISPATCH=0` AND refunds wallet
  const dispatchRes = await app.inject({
    method: "POST",
    url: "/v1/jobs/dispatch",
    payload: {
      accountId: "acc_demo_001",
      quoteId: quoteJson.quoteId,
      userConfirmed: true,
      confirmedPoints: quoteJson.estimatedPoints,
      idempotencyKey: `verify_${quoteJson.quoteId}`,
    },
  });
  assert.equal(dispatchRes.statusCode, 400);
  assert.match(dispatchRes.body, /PAID_NEOWOW_CALL_BLOCKED/);

  // 5. Assert ZERO points spent in both Platform Ledger AND Upstream Neowow Account!
  const afterWallet = ledger.getAccountSnapshot("acc_demo_001");
  assert.equal(afterWallet.availablePoints, 5000);
  assert.equal(afterWallet.heldPoints, 0);

  const afterProfile = await router.neowowProvider.whoami();
  assert.equal(
    afterProfile.points,
    beforeProfile.points,
    `CRITICAL: Upstream Neowow points must remain ${beforeProfile.points}, got ${afterProfile.points}`
  );
  console.log(
    `[5/5] Zero-deduction safety verified: Neowow balance before=${beforeProfile.points}, after=${afterProfile.points} (0 spent); wallet=5000.`
  );

  await app.close();
}

main().catch((err) => {
  console.error("Live verification failed:", err);
  process.exit(1);
});
