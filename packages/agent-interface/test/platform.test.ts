import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CreditBillingLedger, UpstreamModelRouter, loadGatewayConfig } from "@platform/cloud-gateway";
import { exportEditableJianyingDraft } from "@platform/core-jianying";
import { computeShotCameraTransform, interpolate, spring } from "@platform/core-renderer";
import {
  buildCommerceAbVariants,
  compileCommerceMultiSpecTimelines,
  scanCommerceCompliance,
  type SkuFactContract,
} from "@platform/engine-commerce";
import {
  auditTopicNumericClaims,
  buildTopicVariants,
  compileTopicTimeline,
  type TopicBrief,
} from "@platform/engine-topic";

const SAMPLE_SKU: SkuFactContract = {
  skuId: "SKU_TEST_01",
  brandName: "DJI",
  productName: "Pocket 4",
  officialPriceText: "官方价 ¥3199",
  promoConditionDisclaimer: "京东实时价为准",
  verifiedNumbers: ["4", "1", "240", "107", "3199"],
  aigcDisclosureEnabled: true,
  golden3sHook: {
    headline: "1英寸口袋云台",
    narration: "1英寸大底装进口袋，Pocket 4随手开拍。",
    durationSec: 2.5,
  },
  sellingPoints: [
    {
      key: "slowmo",
      headline: "4K 240帧",
      specBadge: "4K/240fps",
      narration: "支持4K 240帧高速慢动作。",
      durationSec: 3.0,
      useControlledI2v: false,
    },
    {
      key: "storage",
      headline: "内置107GB",
      specBadge: "107GB存储",
      narration: "机身自带107GB存储空间。",
      durationSec: 3.0,
      useControlledI2v: false,
    },
  ],
  closingCta: {
    headline: "立即选购",
    narration: "官方价3199元，欢迎下单。",
    durationSec: 2.5,
  },
};

test("Engine B (Commerce): blocks Ad-Law superlatives & unverified numbers, passes valid SKU", () => {
  const cleanAudit = scanCommerceCompliance(SAMPLE_SKU);
  assert.equal(cleanAudit.compliant, true);
  assert.equal(cleanAudit.issues.length, 0);

  const badSku: SkuFactContract = {
    ...SAMPLE_SKU,
    golden3sHook: {
      ...SAMPLE_SKU.golden3sHook,
      headline: "全网最低价！续航999小时",
    },
  };
  const badAudit = scanCommerceCompliance(badSku);
  assert.equal(badAudit.compliant, false);
  assert.ok(badAudit.issues.some((i) => i.category === "ad_law_superlative"));
  assert.ok(badAudit.issues.some((i) => i.category === "unverified_number" && i.matchedToken === "999"));
});

test("Engine B (Commerce): generates distinct safe-zone layouts for 1:1, 3:4, and 9:16 plus 0-cost A/B variants", () => {
  const multi = compileCommerceMultiSpecTimelines(SAMPLE_SKU);
  assert.equal(multi["1:1"].aspectRatio, "1:1");
  assert.equal(multi["3:4"].aspectRatio, "3:4");
  assert.equal(multi["9:16"].aspectRatio, "9:16");

  const price1x1 = multi["1:1"].overlays.find((o) => o.id === "editable_price")!;
  const price9x16 = multi["9:16"].overlays.find((o) => o.id === "editable_price")!;
  assert.notEqual(price1x1.normY, price9x16.normY);

  const variants = buildCommerceAbVariants(
    SAMPLE_SKU,
    "9:16",
    [
      { id: "h1", angleLabel: "痛点", headline: "钩子A", narration: "旁白A 1英寸" },
      { id: "h2", angleLabel: "参数", headline: "钩子B", narration: "旁白B 4K" },
      { id: "h3", angleLabel: "场景", headline: "钩子C", narration: "旁白C 107GB" },
    ],
    4
  );
  assert.equal(variants.length, 4);
  assert.notEqual(variants[0].hookId, variants[1].hookId);
  assert.notDeepEqual(variants[0].sellingPointOrder, variants[1].sellingPointOrder);
});

test("Engine A (Topic) & Core Renderer: fact audit + deterministic spring/camera math", () => {
  const brief: TopicBrief = {
    projectId: "EP_TEST",
    topicTitle: "AI对比",
    aspectRatio: "16:9",
    fps: 30,
    verifiedFactsCorpus: ["2026", "30"],
    openingHook: { headline: "开场", narration: "2026年30帧基准测试。", durationSec: 3 },
    chapters: [{ chapterKey: "c1", chapterTitle: "第一章", narration: "时长30秒对比。", durationSec: 4 }],
    closingCta: { headline: "总结", narration: "欢迎收藏。", durationSec: 2 },
  };
  assert.equal(auditTopicNumericClaims(brief).passed, true);
  const tl = compileTopicTimeline(brief);
  assert.equal(tl.scenario, "topic");
  assert.equal(buildTopicVariants(brief, [{ id: "th1", angleLabel: "默认", headline: "H", narration: "N" }], 2).length, 2);

  assert.equal(interpolate(15, [0, 30], [1, 2]), 1.5);
  const spVal = spring({ frame: 30, fps: 30, from: 0, to: 1 });
  assert.ok(spVal > 0.9 && spVal < 1.1);
  const cam = computeShotCameraTransform({ preset: "parallax_push_in", localFrame: 15, durationFrames: 31, fps: 30 });
  assert.ok(cam.scale > 1.0 && cam.scale < 1.08);
});

test("Core Jianying Exporter: writes valid multi-track draft_content.json & draft_meta_info.json", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-draft-test-"));
  try {
    const multi = compileCommerceMultiSpecTimelines(SAMPLE_SKU);
    const exported = exportEditableJianyingDraft({
      timeline: multi["9:16"],
      outputRootDir: tmpDir,
      installToJianying: false,
      createZipArchive: false,
    });
    assert.ok(exported.trackCount >= 6);
    assert.ok(exported.editableTextSegmentCount >= 8);
    const content = JSON.parse(fs.readFileSync(path.join(exported.draftDir, "draft_content.json"), "utf8"));
    assert.equal(content.canvas_config.width, 1080);
    assert.equal(content.canvas_config.height, 1920);
    assert.ok(content.tracks.some((t: { name: string }) => t.name === "促销价格轨"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Cloud Billing Ledger: enforces device seat limit & Quote -> Hold -> Settle / Refund atomicity", () => {
  const ledger = new CreditBillingLedger();
  ledger.seedAccount({ id: "acc_1", licenseKey: "LIC-12345678", initialPoints: 1000, maxDevices: 1 });

  const act1 = ledger.activateDevice({ licenseKey: "LIC-12345678", deviceFingerprint: "hw_device_A" });
  assert.equal(act1.activated, true);
  assert.throws(() =>
    ledger.activateDevice({ licenseKey: "LIC-12345678", deviceFingerprint: "hw_device_B" })
  );

  const quote = ledger.createQuote({
    accountId: "acc_1",
    deviceFingerprint: "hw_device_A",
    kind: "video_i2v",
    modelId: "neo-video-2-0",
    resolution: "720p",
    durationSec: 5,
  });
  assert.equal(quote.estimatedPoints, 750);

  const hold1 = ledger.holdCredits({
    quoteId: quote.quoteId,
    accountId: "acc_1",
    userConfirmed: true,
    idempotencyKey: "idem_001",
  });
  assert.equal(ledger.getAccountSnapshot("acc_1").availablePoints, 250);
  assert.equal(ledger.getAccountSnapshot("acc_1").heldPoints, 750);

  ledger.settleHold({ holdId: hold1.holdId, outcome: "refunded", reason: "upstream_timeout" });
  assert.equal(ledger.getAccountSnapshot("acc_1").availablePoints, 1000);
  assert.equal(ledger.getAccountSnapshot("acc_1").heldPoints, 0);

  const hold2 = ledger.holdCredits({
    quoteId: quote.quoteId,
    accountId: "acc_1",
    userConfirmed: true,
    idempotencyKey: "idem_002",
  });
  ledger.settleHold({ holdId: hold2.holdId, outcome: "settled", upstreamTaskId: "task_ok_99" });
  assert.equal(ledger.getAccountSnapshot("acc_1").availablePoints, 250);
  assert.equal(ledger.getAccountSnapshot("acc_1").heldPoints, 0);
});

test("Multi-Upstream Router: routes script/image to local 127.0.0.1:3000 & blocks unconfirmed paid Neowow dispatch with full refund", async () => {
  const ledger = new CreditBillingLedger();
  ledger.seedAccount({ id: "acc_live", licenseKey: "LIC-LIVE-001", initialPoints: 2000 });

  const router = new UpstreamModelRouter(
    ledger,
    loadGatewayConfig({
      neowowCliMjsPath: null, // deterministic offline unit check here; live integration verified separately
      neowowAllowPaidDispatch: false,
    })
  );

  // 1. Default image route -> local-openai (`gpt-image-2.6`, 0 pool points)
  const imgQuote = await router.createLiveQuote({
    accountId: "acc_live",
    deviceFingerprint: "hw_studio_01",
    kind: "image",
    modelId: "gpt-image-2.6",
    resolution: "2K",
  });
  assert.equal(imgQuote.providerResolved, "local-openai");
  assert.equal(imgQuote.estimatedPoints, 0);

  // 2. Video route -> neowow (`neo-video-2-0`), dispatch blocked when `neowowAllowPaidDispatch=false` AND wallet auto-refunded!
  const vidQuote = await router.createLiveQuote({
    accountId: "acc_live",
    deviceFingerprint: "hw_studio_01",
    kind: "video_i2v",
    modelId: "neo-video-2-0",
    resolution: "720p",
    durationSec: 5,
  });
  assert.equal(vidQuote.providerResolved, "neowow");
  assert.equal(vidQuote.estimatedPoints, 750);

  await assert.rejects(
    () =>
      router.dispatchConfirmedNeowowJob({
        accountId: "acc_live",
        quoteId: vidQuote.quoteId,
        userConfirmed: true,
        confirmedPoints: vidQuote.estimatedPoints,
        idempotencyKey: "idem_live_block",
      }),
    /未检测到本机 neowow\.mjs|PAID_NEOWOW_CALL_BLOCKED/
  );

  // Wallet balance MUST be 100% intact (2000 available, 0 held) after blocked dispatch!
  const snap = ledger.getAccountSnapshot("acc_live");
  assert.equal(snap.availablePoints, 2000);
  assert.equal(snap.heldPoints, 0);
});

test("SQLite gateway keeps wallet and device binding across restart and rejects cross-device dispatch", {
  skip: Number(process.versions.node.split(".")[0]) < 22,
}, async () => {
  const { buildGatewayApp } = await import("@platform/cloud-gateway");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "studio-billing-"));
  const database = path.join(directory, "ledger.sqlite");
  const config = loadGatewayConfig({ neowowAllowPaidDispatch: false, neowowCliMjsPath: null });
  const ledger = new CreditBillingLedger(database);
  const { app } = buildGatewayApp(ledger, new UpstreamModelRouter(ledger, config), "local-test-key-not-for-production-0123456");
  try {
    ledger.seedAccount({ id: "account-a", licenseKey: "LICENSE-SQLITE-A", initialPoints: 2000 });
    ledger.seedAccount({ id: "legacy-demo", licenseKey: "STUDIO-PRO-2026-DEMO", initialPoints: 5000 });
    const demo = await app.inject({ method: "POST", url: "/v1/auth/activate", payload: {
      licenseKey: "STUDIO-PRO-2026-DEMO", deviceFingerprint: "demo-device",
    } });
    assert.equal(demo.statusCode, 400);
    const activate = async (deviceFingerprint: string) => {
      const response = await app.inject({ method: "POST", url: "/v1/auth/activate", payload: { licenseKey: "LICENSE-SQLITE-A", deviceFingerprint } });
      assert.equal(response.statusCode, 200, response.body);
      return { authorization: "Bearer " + response.json().token };
    };
    const a = await activate("device-a");
    const b = await activate("device-b");
    assert.equal((await app.inject("/v1/account/account-a/balance")).statusCode, 401);
    assert.equal((await app.inject({ url: "/v1/account/account-other/balance", headers: a })).statusCode, 403);
    assert.equal((await app.inject({ method: "POST", url: "/v1/billing/settle", headers: a, payload: {} })).statusCode, 403);
    const response = await app.inject({ method: "POST", url: "/v1/billing/quote", headers: a, payload: {
      accountId: "account-a", deviceFingerprint: "device-a", kind: "video_i2v", modelId: "neo-video-2-0", durationSec: 5,
    } });
    assert.equal(response.statusCode, 200, response.body);
    const quote = response.json();
    const dispatch = (headers: typeof a, idempotencyKey: string) => app.inject({ method: "POST", url: "/v1/jobs/dispatch", headers, payload: {
      accountId: "account-a", quoteId: quote.quoteId, userConfirmed: true, confirmedPoints: quote.estimatedPoints, idempotencyKey,
    } });
    assert.equal((await dispatch(b, "wrong-bound-device")).statusCode, 403);
    assert.match((await dispatch(a, "first-dispatch-qa")).body, /PAID_NEOWOW_CALL_BLOCKED/);
    assert.equal((await dispatch(a, "repeat-with-new-key")).statusCode, 400);
  } finally {
    await app.close();
    try {
      const reopened = new CreditBillingLedger(database);
      try {
        const state = reopened.getAccountSnapshot("account-a");
        assert.deepEqual(state.boundDevices, ["device-a", "device-b"]);
        assert.equal(state.availablePoints, 2000);
        assert.equal(state.heldPoints, 0);
        assert.equal(state.ledgerEntries.length, 1);
      } finally { reopened.close(); }
    } finally {
      fs.rmSync(database, { force: true });
      fs.rmdirSync(directory);
    }
  }
});
