import { downloadJobResult } from "./job-download.js";
import {PaidGenerationSettings} from "./paid-generation-settings.js";
import {
  publicModelSettings,
  saveModelSettings,
  testModelSettings,
} from "./model-settings.js";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { DeviceActivationRequestSchema } from "@platform/contracts";
import {
  issueActivationToken,
  verifyActivationToken,
} from "./activation-token.js";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { loadGatewayConfig } from "./config.js";
import {
  CreditBillingLedger,
  MODEL_PRICING_CATALOG,
} from "./ledger-service.js";
import { UpstreamModelRouter } from "./router-service.js";

const DEMO_LICENSE = "STUDIO-PRO-2026-DEMO";

export function buildGatewayApp(
  ledger = new CreditBillingLedger(),
  router = new UpstreamModelRouter(ledger, loadGatewayConfig()),
  authSecret = "",
) {
  if (authSecret && Buffer.byteLength(authSecret) < 32)
    throw new Error("GATEWAY_JWT_SECRET 至少需要 32 字节");
  if (router.config.neowowAllowPaidDispatch && !authSecret)
    throw new Error("启用付费派发需要设备激活鉴权");
  const paidGeneration=new PaidGenerationSettings(router.config,!!authSecret);
  const app = Fastify({ logger: false });
  app.addHook("onClose", async () => {
    ledger.close();
  });

  // Enable CORS so Tauri WebView2 / Vite Studio UI (`127.0.0.1:1420`) can call Cloud Gateway directly
  app.addHook("onRequest", async (req, reply) => {
    const origin = req.headers.origin;
    if (
      origin &&
      !/^https?:\/\/(?:127\.0\.0\.1|localhost|tauri\.localhost)(?::\d+)?$/.test(
        origin,
      ) &&
      origin !== "tauri://localhost"
    ) {
      return reply.code(403).send({ error: "Origin denied" });
    }
    if (origin) reply.header("Access-Control-Allow-Origin", origin);
    reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    reply.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      return reply.code(204).send();
    }
  });

  app.addHook("preHandler", async (req, reply) => {
    const route = req.routeOptions.url;
    if (
      !authSecret ||
      !route?.startsWith("/v1/") ||
      route === "/v1/auth/activate"
    )
      return;
    let claims;
    try {
      const bearer = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
      if (!bearer) throw new Error("设备未激活");
      claims = verifyActivationToken(bearer[1], authSecret);
      if (!ledger.getAccountOrThrow(claims.sub).boundDevices.has(claims.device))
        throw new Error("设备绑定失效");
    } catch {
      return reply.code(401).send({ error: "请激活设备或重新登录" });
    }
    const body = req.body as
      | { accountId?: string; deviceFingerprint?: string; quoteId?: string }
      | undefined;
    const params = req.params as
      { accountId?: string; jobId?: string } | undefined;
    if (
      (body?.accountId !== undefined && body.accountId !== claims.sub) ||
      (body?.deviceFingerprint !== undefined &&
        body.deviceFingerprint !== claims.device) ||
      (params?.accountId !== undefined && params.accountId !== claims.sub) ||
      (params?.jobId !== undefined &&
        ledger.findJob(params.jobId)?.accountId !== claims.sub) ||
      ["/v1/billing/hold", "/v1/billing/settle", "/v1/assets/upload"].includes(
        route,
      )
    ) {
      return reply.code(403).send({ error: "当前设备无权访问此操作" });
    }
    if (["/v1/jobs/dispatch","/v1/jobs/recover"].includes(route) && body?.quoteId) {
      try {
        const quote = ledger.getStoredQuoteOrThrow(body.quoteId);
        if (
          quote.accountId !== claims.sub ||
          quote.originalRequest.deviceFingerprint !== claims.device
        ) {
          return reply.code(403).send({ error: "报价单与激活设备不匹配" });
        }
      } catch {
        return reply.code(400).send({ error: "报价单不存在，请重新报价" });
      }
    }
  });

  app.get("/health", async () => ({
    status: "ok",
    pid:process.pid,
    instanceId:process.env.STUDIO_NATIVE_INSTANCE,
    activationRequired: Boolean(authSecret),
    registeredModels: Object.keys(MODEL_PRICING_CATALOG),
  }));

  app.get("/v1/settings/models", async () =>
    publicModelSettings(router.config),
  );
  app.get("/v1/settings/paid-generation",async()=>paidGeneration.public());
  app.post("/v1/settings/paid-generation",async(req,reply)=>{try{return paidGeneration.save(req.body);}catch(error){return reply.code((error as any).statusCode??400).send({error:(error as Error).message});}});
  app.post("/v1/settings/models", async (req, reply) => {
    try {
      return saveModelSettings(router.config, req.body);
    } catch (error) {
      return reply
        .code(400)
        .send({
          error: error instanceof Error ? error.message : String(error),
        });
    }
  });
  app.post("/v1/settings/models/test", async (_req, reply) => {
    try {
      return await testModelSettings(router.config);
    } catch {
      return reply
        .code(400)
        .send({ error: "模型服务连接失败，请检查地址、密钥和网络" });
    }
  });

  app.get("/v1/models/catalog", async (_req, reply) => {
    try {
      return await router.fetchUnifiedCatalog();
    } catch (err) {
      return reply
        .code(500)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/v1/auth/activate", async (req, reply) => {
    try {
      const activation = DeviceActivationRequestSchema.parse(req.body);
      if (authSecret && activation.licenseKey === DEMO_LICENSE) {
        return reply.code(400).send({ error: "演示激活码不可用于鉴权模式" });
      }
      const result = ledger.activateDevice(activation);
      return authSecret
        ? {
            ...result,
            token: issueActivationToken(
              result.accountId,
              activation.deviceFingerprint,
              authSecret,
            ),
          }
        : result;
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  /** Live Upstream Quote (`local-openai` = 0 pool points; `neowow` = real `neowow gen --dry-run` estimate) */
  app.post("/v1/billing/quote", async (req, reply) => {
    try {
      return await router.createLiveQuote(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/v1/billing/hold", async (req, reply) => {
    try {
      return ledger.holdCredits(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/v1/billing/settle", async (req, reply) => {
    try {
      return ledger.settleHold(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  /** Script Generation via Local OpenAI Gateway (`http://127.0.0.1:3000/v1/chat/completions`) */
  app.post("/v1/llm/publish", async (req, reply) => {
    try {
      return await router.localProvider.generatePublishMaterial(req.body);
    } catch (error) {
      return reply
        .code(400)
        .send({
          error: error instanceof Error ? error.message : String(error),
        });
    }
  });

  app.post("/v1/llm/script", async (req, reply) => {
    try {
      return await router.generateScriptViaLocalGateway(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  /** Image Generation via Local OpenAI Gateway (`http://127.0.0.1:3000/v1/images/generations`, `gpt-image-2.6`) */
  app.post("/v1/images/generate", async (req, reply) => {
    try {
      return await router.generateImageViaLocalGateway(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  /** Reference Media OSS Upload (`neowow upload` with MD5 deduplication) */
  app.post<{ Body: { filePath: string } }>(
    "/v1/assets/upload",
    async (req, reply) => {
      try {
        if (!req.body?.filePath) throw new Error("Missing filePath");
        return await router.uploadAssetToNeowowOss(req.body.filePath);
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  /** Confirmed Paid Job Dispatch (requires valid `quoteId`, `userConfirmed: true`, `confirmedPoints`, & safety switch) */
  app.post("/v1/jobs/dispatch", async (req, reply) => {
    try {
      return await router.dispatchConfirmedNeowowJob(req.body);
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/v1/jobs/recover",async(req,reply)=>{try{return await router.recoverDispatchedNeowowJob(req.body);}catch(error){return reply.code(400).send({error:(error as Error).message});}});

  app.post<{ Params: { jobId: string }; Body: { index?: number } }>(
    "/v1/jobs/:jobId/download",
    async (req, reply) => {
      try {
        return await downloadJobResult(
          ledger,
          router.config,
          req.params.jobId,
          req.body?.index ?? 0,
        );
      } catch (error) {
        return reply
          .code(400)
          .send({
            error: error instanceof Error ? error.message : String(error),
          });
      }
    },
  );

  app.get<{ Params: { accountId: string } }>(
    "/v1/account/:accountId/jobs",
    async (req) => {
      return ledger.listJobs(req.params.accountId);
    },
  );

  app.get<{ Params: { jobId: string } }>(
    "/v1/jobs/:jobId/poll",
    async (req, reply) => {
      try {
        return await router.pollDispatchedJob(req.params.jobId);
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  app.get<{ Params: { accountId: string } }>(
    "/v1/account/:accountId/balance",
    async (req, reply) => {
      try {
        return ledger.getAccountSnapshot(req.params.accountId);
      } catch (err) {
        return reply
          .code(404)
          .send({ error: err instanceof Error ? err.message : String(err) });
      }
    },
  );

  return { app, ledger, router };
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule && process.env.STUDIO_EMBEDDED_GATEWAY!=="1") {
  const config = loadGatewayConfig();
  mkdirSync(config.stateDir, { recursive: true });
  const ledger = new CreditBillingLedger(
    process.env.GATEWAY_DB_PATH ?? path.join(config.stateDir, "ledger.sqlite"),
  );
  const authSecret = process.env.GATEWAY_JWT_SECRET ?? "";
  const host = process.env.GATEWAY_HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1" && !authSecret)
    throw new Error("网关对外监听需要配置设备鉴权");
  const { app, router } = buildGatewayApp(
    ledger,
    new UpstreamModelRouter(ledger, config),
    authSecret,
  );
  const licenseKey =
    process.env.GATEWAY_INITIAL_LICENSE ??
    (authSecret ? undefined : DEMO_LICENSE);
  if (authSecret && licenseKey === DEMO_LICENSE)
    throw new Error("鉴权模式需要专用激活码");
  if (licenseKey)
    ledger.seedAccount({
      id: authSecret
        ? (process.env.GATEWAY_INITIAL_ACCOUNT_ID ?? "acc_initial_001")
        : "acc_demo_001",
      licenseKey,
      initialPoints: 5000,
      maxDevices: 3,
    });
  const port = Number(process.env.GATEWAY_PORT ?? 4310);
  app.listen({ port, host }).then(() => {
    process.stdout.write(
      `[cloud-gateway] Live Multi-Upstream Gateway listening on http://127.0.0.1:${port}\n` +
        `[cloud-gateway] Routing: ${JSON.stringify(router.getRoutingSummary())}\n`,
    );
  });
}
