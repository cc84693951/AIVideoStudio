import { randomUUID } from "node:crypto";
import {
  BillingQuoteRequestSchema,
  type BillingQuoteResponse,
  ConfirmedJobDispatchRequestSchema,
  ImageGenerateRequestSchema,
  ScriptGenerateRequestSchema,
} from "@platform/contracts";
import { type GatewayRuntimeConfig, loadGatewayConfig, redactSecret } from "./config.js";
import { CreditBillingLedger } from "./ledger-service.js";
import { LocalOpenAiProvider } from "./providers/local-openai-provider.js";
import {
  AUTHORIZED_PAID_DISPATCH_SYMBOL,
  NeowowCliProvider,
} from "./providers/neowow-cli-provider.js";

export interface DispatchedUpstreamJob {
  jobId: string;
  quoteId: string;
  holdId: string;
  accountId: string;
  provider: "neowow";
  modelId: string;
  taskId: string;
  sessionId: string;
  nodeKey: string;
  status: "PENDING" | "SUCCESS" | "FAILED";
  resultUrls: string[];
  errorMessage?: string;
}

const MODEL_ALIASES: Record<string, string> = {
  "seedance-2.0": "neo-video-2-0",
  "seedance-2.5": "doubao-seedance-2-5-260628",
  "wan-3.0": "wan3.0-video",
  "seed-audio-clone": "seed-audio-1.0",
};

/**
 * Unified Multi-Upstream Router (`UpstreamModelRouter`)
 *
 * Routing Table:
 * - `llm_script` -> Local OpenAI Gateway (`http://127.0.0.1:3000/v1`, `gpt-6` / `gpt-6-mini`)
 * - `image`      -> Defaults to Local OpenAI Gateway (`http://127.0.0.1:3000/v1`, `gpt-image-2.6`);
 *                   switches to Neowow (`gpt-image-2.6-flare` / `sunburst`) when `provider: "neowow"`
 * - `video_i2v`  -> Live Neowow CLI (`neo-video-2-0` / `doubao-seedance-2-5-260628` / `wan3.0-video` `--universal`)
 * - `tts_clone`  -> Live Neowow CLI (`seed-audio-1.0` `--engine seed`)
 */
export class UpstreamModelRouter {
  public readonly localProvider: LocalOpenAiProvider;
  public readonly neowowProvider: NeowowCliProvider;


  constructor(
    public readonly ledger = new CreditBillingLedger(),
    public readonly config: GatewayRuntimeConfig = loadGatewayConfig()
  ) {
    this.localProvider = new LocalOpenAiProvider(config);
    this.neowowProvider = new NeowowCliProvider(config);
  }

  getRoutingSummary() {
    return {
      localGateway: {
        baseUrl: this.config.localOpenAiBaseUrl,
        apiKeyMasked: redactSecret(this.config.localOpenAiApiKey),
        defaultScriptModel: this.config.localDefaultScriptModel,
        fastScriptModel: this.config.localFastScriptModel,
        defaultImageModel: this.config.localDefaultImageModel,
      },
      neowowUpstream: {
        cliReady: this.neowowProvider.isAvailable(),
        cliPath: this.config.neowowCliMjsPath,
        allowPaidDispatch: this.config.neowowAllowPaidDispatch,
        defaultVideoModel: "neo-video-2-0",
        defaultAudioModel: "seed-audio-1.0",
      },
    };
  }

  private resolveTargetProvider(kind: string, explicitProvider: string, modelId: string): "local-openai" | "neowow" {
    if (explicitProvider === "local-openai" || explicitProvider === "neowow") {
      return explicitProvider;
    }
    if (kind === "llm_script") return "local-openai";
    if (kind === "image") {
      if (modelId.startsWith("gpt-image-2.6-")) return "neowow";
      return "local-openai";
    }
    return "neowow";
  }

  async fetchUnifiedCatalog() {
    const [localModels, neowowCatalog, neowowProfile] = await Promise.all([
      this.localProvider.listModels().catch((e) => ({ error: (e as Error).message, models: [] })),
      this.neowowProvider.isAvailable()
        ? this.neowowProvider.fetchLiveCatalog().catch((e) => ({ error: (e as Error).message }))
        : Promise.resolve({ skipped: "neowow_cli_unavailable" }),
      this.neowowProvider.isAvailable()
        ? this.neowowProvider.whoami().catch(() => null)
        : Promise.resolve(null),
    ]);

    return {
      routingPolicy: {
        llm_script: "local-openai (http://127.0.0.1:3000/v1)",
        image_default: "local-openai (gpt-image-2.6 @ http://127.0.0.1:3000/v1)",
        image_special_formats: "neowow (gpt-image-2.6-flare / sunburst for SVG/GIF/Canvas)",
        video_i2v: "neowow (--universal Seedance 2.0 / Seedance 2.5 / Wan 3.0)",
        tts_clone: "neowow (SeedAudio 1.0)",
      },
      localGatewayModels: localModels,
      neowowUpstreamProfile: neowowProfile,
      neowowCatalog,
    };
  }

  /**
   * Real Upstream Dry-Run Quote:
   * - Local OpenAI routes (`llm_script` / `gpt-image-2.6`) cost 0 Neowow points (`local_zero_pool`)
   * - Neowow routes (`video_i2v` / `tts_clone` / `neowow image`) execute live `neowow gen ... --dry-run`
   *   to fetch exact server-calculated `estimate.points` + current Neowow account balance!
   */
  async createLiveQuote(raw: unknown): Promise<BillingQuoteResponse> {
    const parsed = BillingQuoteRequestSchema.parse(raw);
    const normalizedModelId = MODEL_ALIASES[parsed.modelId] ?? parsed.modelId;
    const req = { ...parsed, modelId: normalizedModelId };
    const acc = this.ledger.getAccountOrThrow(req.accountId);

    const provider = this.resolveTargetProvider(req.kind, req.provider, req.modelId);
    const refCount = Math.max(req.referenceImageCount, req.referenceImageUrls.length);
    if (refCount > 9) {
      throw new Error(`参考图数量超限（当前 ${refCount} 张，上限 9 张），已在预估前拦截`);
    }

    if (provider === "local-openai") {
      return this.ledger.saveQuote(req, {
        providerResolved: "local-openai",
        pricingSource: "local_zero_pool",
        modelId: req.modelId,
        modelDisplayName:
          req.kind === "image"
            ? `本地网关生图 (${req.modelId})`
            : `本地网关脚本模型 (${req.modelId})`,
        kind: req.kind,
        aspectRatio: req.aspectRatio,
        resolution: req.resolution,
        durationSec: req.durationSec,
        referenceSummary: "本地网关直连（0 平台积分 / 0 Neowow 积分）",
        estimatedPoints: 0,
        currentBalancePoints: acc.availablePoints,
        sufficientBalance: true,
        breakdown: `由本地 ${this.config.localOpenAiBaseUrl} 直接承载，不消耗云端积分池`,
        warnings: [],
      });
    }

    if (!this.neowowProvider.isAvailable()) {
      return this.ledger.createQuote(req);
    }

    const live = await this.neowowProvider.quoteViaLiveDryRun(req);
    return this.ledger.saveQuote(req, {
      providerResolved: "neowow",
      pricingSource: "neowow_live_dry_run",
      modelId: req.modelId,
      modelDisplayName: live.modelDisplayName,
      kind: req.kind,
      aspectRatio: req.aspectRatio,
      resolution: req.resolution,
      durationSec: req.durationSec,
      referenceSummary:
        `${req.kind === "video_i2v" ? (req.videoMode==="extend"?"视频延长模式（--extend）":req.videoMode==="edit"?"视频编辑模式（--edit）":"全能参考模式（--universal）") : req.kind === "tts_clone" ? (req.audioEngine === "minimax" ? "MiniMax 音色配音" : "SeedAudio 场景配音") : "图片参考生成"}：${req.referenceImageUrls.length} 张图片 / ${req.referenceVideoUrls?.length ?? 0} 段视频 / ${req.referenceAudioUrls.length} 段音频`,
      estimatedPoints: live.points,
      currentBalancePoints: acc.availablePoints,
      upstreamAccountPoints: live.upstreamBalancePoints,
      sufficientBalance:
        acc.availablePoints >= live.points && live.upstreamBalancePoints >= live.points,
      breakdown: live.breakdown,
      warnings: live.warnings,
    });
  }

  async generateScriptViaLocalGateway(raw: unknown) {
    const req = ScriptGenerateRequestSchema.parse(raw);
    return this.localProvider.generateStructuredScript(req);
  }

  async generateImageViaLocalGateway(raw: unknown) {
    const req = ImageGenerateRequestSchema.parse(raw);
    return this.localProvider.generateImage(req);
  }

  async uploadAssetToNeowowOss(localFilePath: string) {
    return this.neowowProvider.uploadLocalAsset(localFilePath);
  }

  /**
   * Two-Phase Confirmed Paid Job Dispatch:
   * 1. Verifies `userConfirmed: true` AND `confirmedPoints === quote.estimatedPoints`
   * 2. Atomically holds customer points in `CreditBillingLedger`
   * 3. Submits to Neowow ONLY if `neowowAllowPaidDispatch` is enabled; if blocked or upstream fails,
   *    automatically refunds the held customer points immediately!
   */
  async dispatchConfirmedNeowowJob(raw: unknown): Promise<DispatchedUpstreamJob> {
    const req = ConfirmedJobDispatchRequestSchema.parse(raw);
    const quote = this.ledger.getStoredQuoteOrThrow(req.quoteId);

    if (quote.accountId !== req.accountId) {
      throw new Error("报价单归属账户不匹配");
    }
    if (req.confirmedPoints !== quote.estimatedPoints) {
      throw new Error(
        `确认积分(${req.confirmedPoints})与报价单预估积分(${quote.estimatedPoints})不一致，请重新获取报价`
      );
    }
    const prior=this.ledger.listJobs(req.accountId).find(job=>job.quoteId===req.quoteId);
    if(prior){const {existing}=this.ledger.beginDispatch({quoteId:req.quoteId,accountId:req.accountId,userConfirmed:true,idempotencyKey:req.idempotencyKey});return existing!;}
    if(this.config.neowowMaxPointsPerTask!==undefined&&quote.estimatedPoints>this.config.neowowMaxPointsPerTask)throw new Error("PAID_POINT_LIMIT_EXCEEDED: 本次报价超过单次积分上限，请调整规格或明确修改上限后重新确认");

    const { hold, existing } = this.ledger.beginDispatch({
      quoteId: req.quoteId,
      accountId: req.accountId,
      userConfirmed: true,
      idempotencyKey: req.idempotencyKey,
    });
    if (existing) return existing;

    if (!this.config.neowowAllowPaidDispatch || quote.pricingSource !== "neowow_live_dry_run") {
      this.ledger.settleHold({ holdId: hold.holdId, outcome: "refunded", reason: "PAID_NEOWOW_CALL_BLOCKED" });
      throw new Error("PAID_NEOWOW_CALL_BLOCKED: 正式派发未启用或缺少实时报价");
    }

    let submitted;
    try {
      submitted = await this.neowowProvider.submitConfirmedJob(quote.originalRequest, AUTHORIZED_PAID_DISPATCH_SYMBOL);
      if (!submitted.taskId) throw new Error("上游未返回任务编号");
    } catch (error) {
      // Do not submit again after an ambiguous upstream response.
      if (/PAID_NEOWOW_CALL_BLOCKED|未检测到本机|\|\s*errCode=/i.test(String(error))) {
        this.ledger.settleHold({ holdId: hold.holdId, outcome: "refunded", reason: String(error) });
      }
      throw error;
    }

    return this.ledger.saveJob({
      jobId: "job_" + randomUUID().slice(0, 12),
      quoteId: quote.quoteId,
      holdId: hold.holdId,
      accountId: req.accountId,
      provider: "neowow",
      modelId: quote.modelId,
      taskId: submitted.taskId,
      sessionId: submitted.sessionId,
      nodeKey: submitted.nodeKey,
      status: "PENDING",
      resultUrls: [],
    });
  }

  async recoverDispatchedNeowowJob(raw:any):Promise<DispatchedUpstreamJob>{
    if(typeof raw.taskId!=="string"||!/^[-A-Za-z0-9_.:]{1,200}$/.test(raw.taskId)||raw.taskId.startsWith("-"))throw new Error("请填写有效的原平台任务号");
    const quote=this.ledger.getStoredQuoteOrThrow(String(raw.quoteId)),request=quote.originalRequest;
    if(raw.accountId!==quote.accountId||raw.deviceFingerprint!==request.deviceFingerprint)throw new Error("原报价与账户设备不匹配");
    if(quote.pricingSource!=="neowow_live_dry_run"||!request.canvasSessionId)throw new Error("原报价缺少NeoWoW画布凭据");
    const hold=this.ledger.claimedDispatch(quote.accountId,quote.quoteId);
    if(hold.job){if(hold.job.taskId!==raw.taskId)throw new Error("原收据已绑定其他任务号");return this.pollDispatchedJob(hold.job.jobId);}
    // Query exactly the supplied original task in the original canvas. Never gen/dispatch.
    const polled=await this.neowowProvider.pollTaskOnce(raw.taskId,request.canvasSessionId);
    if(!["PENDING","PROCESSING","RUNNING","QUEUED","SUCCESS","FAILED"].includes(polled.status))throw new Error("平台没有返回可识别的原任务状态");
    return this.ledger.recoverJob({jobId:"job_"+randomUUID().slice(0,12),quoteId:quote.quoteId,holdId:hold.holdId,accountId:quote.accountId,provider:"neowow",modelId:quote.modelId,taskId:raw.taskId,sessionId:request.canvasSessionId,nodeKey:"recovered-original-task",status:polled.status==="SUCCESS"?"SUCCESS":polled.status==="FAILED"?"FAILED":"PENDING",resultUrls:polled.resultUrls,errorMessage:polled.errorMessage});
  }

  async pollDispatchedJob(jobId: string): Promise<DispatchedUpstreamJob> {
    const job = this.ledger.findJob(jobId);
    if (!job) throw new Error(`未找到已投递任务: ${jobId}`);
    if (job.status === "SUCCESS" || job.status === "FAILED") return job;

    const polled = await this.neowowProvider.pollTaskOnce(job.taskId, job.sessionId);
    if (polled.status === "SUCCESS") {
      return this.ledger.saveJob({ ...job, status: "SUCCESS", resultUrls: polled.resultUrls });
    }
    if (polled.status === "FAILED") {
      return this.ledger.saveJob({ ...job, status: "FAILED", errorMessage: polled.errorMessage ?? "Upstream generation failed" });
    }
    return job;
  }
}
