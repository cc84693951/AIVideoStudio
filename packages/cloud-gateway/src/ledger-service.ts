import { randomUUID } from "node:crypto";
import { SqliteLedgerStore } from "./sqlite-ledger-store.js";
import type { DispatchedUpstreamJob } from "./router-service.js";
import {
  BillingHoldRequestSchema,
  type BillingQuoteRequest,
  BillingQuoteRequestSchema,
  type BillingQuoteResponse,
  BillingSettleRequestSchema,
  DeviceActivationRequestSchema,
} from "@platform/contracts";

interface ModelPricingRule {
  displayName: string;
  provider: "local-openai" | "neowow";
  kind: "image" | "video_i2v" | "tts_clone" | "llm_script";
  basePoints: number;
  resolutionMultipliers: Record<string, number>;
}

/**
 * Fallback & Local Pricing Matrix (used for offline unit tests and local zero-cost routes;
 * live Neowow quotes override `estimatedPoints` with real `neowow gen --dry-run` server estimates!)
 */
export const MODEL_PRICING_CATALOG: Record<string, ModelPricingRule> = {
  "gpt-6": {
    displayName: "Local GPT-6 (旗舰脚本/分镜编导 · 本地 127.0.0.1:3000)",
    provider: "local-openai",
    kind: "llm_script",
    basePoints: 0,
    resolutionMultipliers: { "720p": 1.0 },
  },
  "gpt-6-mini": {
    displayName: "Local GPT-6-Mini (极速脚本/判官改写 · 本地 127.0.0.1:3000)",
    provider: "local-openai",
    kind: "llm_script",
    basePoints: 0,
    resolutionMultipliers: { "720p": 1.0 },
  },
  "gpt-image-2.6": {
    displayName: "Local GPT Image 2.6 (本地网关生图 · 127.0.0.1:3000)",
    provider: "local-openai",
    kind: "image",
    basePoints: 0,
    resolutionMultipliers: { "1K": 1.0, "2K": 1.0, "4K": 1.0 },
  },
  "gpt-image-2.6-flare": {
    displayName: "Neo Image 2.6 Flare (Neowow 透明底/GIF/SVG)",
    provider: "neowow",
    kind: "image",
    basePoints: 64,
    resolutionMultipliers: { "1K": 1.0, "2K": 1.5, "4K": 2.5 },
  },
  "gpt-image-2.6-sunburst": {
    displayName: "Neo Image 2.6 Sunburst (Neowow 高精构图/密集文字)",
    provider: "neowow",
    kind: "image",
    basePoints: 90,
    resolutionMultipliers: { "1K": 1.0, "2K": 1.6, "4K": 2.8 },
  },
  "neo-video-2-0": {
    displayName: "Seedance 2.0 (Neowow 全能参考视频 · 默认 720p)",
    provider: "neowow",
    kind: "video_i2v",
    basePoints: 75,
    resolutionMultipliers: { "480p": 1.0, "720p": 2.0, "1080p": 4.5 },
  },
  "seedance-2.0": {
    displayName: "Seedance 2.0 Alias (兼容别名 -> neo-video-2-0)",
    provider: "neowow",
    kind: "video_i2v",
    basePoints: 18,
    resolutionMultipliers: { "480p": 1.0, "720p": 2.0, "1080p": 4.5 },
  },
  "doubao-seedance-2-5-260628": {
    displayName: "Seedance 2.5 (Neowow 高动态全能视频)",
    provider: "neowow",
    kind: "video_i2v",
    basePoints: 110,
    resolutionMultipliers: { "480p": 1.0, "720p": 2.0, "1080p": 4.5 },
  },
  "wan3.0-video": {
    displayName: "Wan 3.0 Video (Neowow 商品轻运动全能参考)",
    provider: "neowow",
    kind: "video_i2v",
    basePoints: 65,
    resolutionMultipliers: { "480p": 1.0, "720p": 1.8, "1080p": 3.8 },
  },
  "seed-audio-1.0": {
    displayName: "SeedAudio 1.0 (Neowow 场景克隆配音)",
    provider: "neowow",
    kind: "tts_clone",
    basePoints: 3,
    resolutionMultipliers: { "720p": 1.0 },
  },
};

export interface AccountRecord {
  id: string;
  licenseKey: string;
  maxDevices: number;
  boundDevices: Set<string>;
  availablePoints: number;
  heldPoints: number;
}

export interface StoredQuote extends BillingQuoteResponse {
  accountId: string;
  originalRequest: BillingQuoteRequest;
}

export interface StoredHold {
  holdId: string;
  quoteId: string;
  accountId: string;
  idempotencyKey: string;
  points: number;
  modelId: string;
  status: "held" | "settled" | "refunded";
  dispatchClaimed?: boolean;
  job?: DispatchedUpstreamJob;
  upstreamTaskId?: string;
}

export class CreditBillingLedger {
  private accounts = new Map<string, AccountRecord>();
  private licenseIndex = new Map<string, string>();
  private quotes = new Map<string, StoredQuote>();
  private holds = new Map<string, StoredHold>();
  private idempotencyIndex = new Map<string, StoredHold>();
  private auditTrail: Array<{
    accountId: string;
    holdId?: string;
    deltaPoints: number;
    availableAfter: number;
    reason: string;
  }> = [];

  private readonly store?: SqliteLedgerStore;
  private writing = false;

  constructor(databasePath?: string) {
    if (databasePath) {
      this.store = new SqliteLedgerStore(databasePath);
      this.restore(this.store.read());
    }
  }

  close() { this.store?.close(); }

  private restore(raw?: string) {
    if (!raw) return;
    const state = JSON.parse(raw) as {
      accounts: (Omit<AccountRecord, "boundDevices"> & { boundDevices: string[] })[];
      quotes: StoredQuote[];
      holds: StoredHold[];
      entries: CreditBillingLedger["auditTrail"];
    };
    this.accounts = new Map(state.accounts.map((a) => [a.id, { ...a, boundDevices: new Set(a.boundDevices) }]));
    this.licenseIndex = new Map(Array.from(this.accounts.values(), (a) => [a.licenseKey, a.id]));
    this.quotes = new Map(state.quotes.map((q) => [q.quoteId, q]));
    this.holds = new Map(state.holds.map((h) => [h.holdId, h]));
    this.idempotencyIndex = new Map(state.holds.map((h) => [h.idempotencyKey, h]));
    this.auditTrail = state.entries;
  }

  private transaction<T>(apply: () => T): T {
    if (!this.store || this.writing) return apply();
    this.writing = true;
    try {
      return this.store.update((before) => {
        this.restore(before);
        const result = apply();
        return {
          result,
          snapshot: JSON.stringify({
            accounts: Array.from(this.accounts.values(), (a) => ({ ...a, boundDevices: Array.from(a.boundDevices) })),
            quotes: Array.from(this.quotes.values()),
            holds: Array.from(this.holds.values()),
            entries: this.auditTrail,
          }),
        };
      });
    } finally {
      this.writing = false;
      this.restore(this.store.read());
    }
  }

  beginDispatch(raw: unknown) {
    return this.transaction(() => {
      const request = BillingHoldRequestSchema.parse(raw);
      const claimed = Array.from(this.holds.values()).find((hold) => hold.quoteId === request.quoteId && hold.dispatchClaimed);
      if (claimed && claimed.idempotencyKey !== request.idempotencyKey) throw new Error("该报价单已用于派发，请重新报价");
      const hold = this.holdCredits(request);
      if (hold.job) return { hold, existing: hold.job };
      if (hold.status !== "held" || hold.dispatchClaimed) throw new Error("该报价单已投递、退款或正在核对，请勿重复提交");
      hold.dispatchClaimed = true;
      return { hold };
    });
  }

  listJobs(accountId: string) {
    if (!this.writing) this.restore(this.store?.read());
    return Array.from(this.holds.values())
      .map(hold => hold.job)
      .filter((job): job is DispatchedUpstreamJob => Boolean(job && job.accountId === accountId));
  }

  findJob(jobId: string) {
    if (!this.writing) this.restore(this.store?.read());
    return Array.from(this.holds.values()).find((h) => h.job?.jobId === jobId)?.job;
  }

  claimedDispatch(accountId:string,quoteId:string){
    if(!this.writing)this.restore(this.store?.read());
    const hold=Array.from(this.holds.values()).find(item=>item.quoteId===quoteId&&item.accountId===accountId&&item.dispatchClaimed);
    if(!hold)throw new Error("原报价没有已提交的积分冻结记录");
    if(hold.status!=="held"&&!hold.job)throw new Error("原冻结记录已结束，不能绑定新任务");
    return hold;
  }
  recoverJob(job:DispatchedUpstreamJob){return this.transaction(()=>{
    const hold=this.claimedDispatch(job.accountId,job.quoteId);
    if(hold.job){if(hold.job.taskId!==job.taskId)throw new Error("原收据已绑定其他任务号");return hold.job;}
    const used=Array.from(this.holds.values()).find(item=>item.job?.taskId===job.taskId&&item.job.sessionId===job.sessionId);
    if(used)throw new Error("该平台任务已绑定其他报价记录");
    if(hold.holdId!==job.holdId)throw new Error("冻结记录不匹配");
    return this.saveJob(job);
  });}
  saveJob(job: DispatchedUpstreamJob) {
    return this.transaction(() => {
      const hold = this.holds.get(job.holdId);
      if (!hold) throw new Error("任务缺少积分冻结记录");
      if (hold.job && hold.job.status !== "PENDING") return hold.job;
      hold.job = job;
      if (job.status !== "PENDING") {
        this.settleHold({
          holdId: job.holdId, upstreamTaskId: job.taskId, reason: job.errorMessage,
          outcome: job.status === "SUCCESS" ? "settled" : "refunded",
        });
      }
      return job;
    });
  }

  seedAccount(params: { id: string; licenseKey: string; initialPoints: number; maxDevices?: number }) {
    return this.transaction(() => this.seedAccountUnsafe(params));
  }

  private seedAccountUnsafe(params: { id: string; licenseKey: string; initialPoints: number; maxDevices?: number }) {
    const persisted = this.accounts.get(params.id);
    if (persisted) return persisted;
    if (this.licenseIndex.has(params.licenseKey)) throw new Error("激活码已经绑定到账户");
    const acc: AccountRecord = {
      id: params.id,
      licenseKey: params.licenseKey,
      maxDevices: params.maxDevices ?? 2,
      boundDevices: new Set(),
      availablePoints: params.initialPoints,
      heldPoints: 0,
    };
    this.accounts.set(acc.id, acc);
    this.licenseIndex.set(acc.licenseKey, acc.id);
    return acc;
  }

  getAccountOrThrow(accountId: string): AccountRecord {
    if (!this.writing) this.restore(this.store?.read());
    const acc = this.accounts.get(accountId);
    if (!acc) throw new Error(`账户不存在: ${accountId}`);
    return acc;
  }

  activateDevice(raw: unknown) {
    return this.transaction(() => this.activateDeviceUnsafe(raw));
  }
  replaceLocalLicense(accountId:string,licenseKey:string){return this.transaction(()=>{if(licenseKey.length<64)throw new Error("本机激活凭据长度不足");const account=this.getAccountOrThrow(accountId),owner=this.licenseIndex.get(licenseKey);if(owner&&owner!==accountId)throw new Error("本机激活凭据已占用");this.licenseIndex.delete(account.licenseKey);account.licenseKey=licenseKey;this.licenseIndex.set(licenseKey,accountId);});}

  private activateDeviceUnsafe(raw: unknown) {
    const req = DeviceActivationRequestSchema.parse(raw);
    const accountId = this.licenseIndex.get(req.licenseKey);
    if (!accountId) {
      throw new Error("无效的激活码（License Key 不存在）");
    }
    const acc = this.accounts.get(accountId)!;
    if (!acc.boundDevices.has(req.deviceFingerprint)) {
      if (acc.boundDevices.size >= acc.maxDevices) {
        throw new Error(`设备激活数已达上限（最多允许 ${acc.maxDevices} 台设备绑定）`);
      }
      acc.boundDevices.add(req.deviceFingerprint);
    }
    return {
      activated: true,
      accountId: acc.id,
      boundDeviceCount: acc.boundDevices.size,
      maxDevices: acc.maxDevices,
      availablePoints: acc.availablePoints,
      heldPoints: acc.heldPoints,
    };
  }

  /** Save a quote produced by live upstream `--dry-run` or local zero-pool router */
  saveQuote(req: BillingQuoteRequest, quotePayload: Omit<BillingQuoteResponse, "quoteId" | "expiresAtIso">): BillingQuoteResponse {
    return this.transaction(() => this.saveQuoteUnsafe(req, quotePayload));
  }

  private saveQuoteUnsafe(req: BillingQuoteRequest, quotePayload: Omit<BillingQuoteResponse, "quoteId" | "expiresAtIso">): BillingQuoteResponse {
    const stored: StoredQuote = {
      ...quotePayload,
      quoteId: `qt_${randomUUID().slice(0, 12)}`,
      expiresAtIso: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      accountId: req.accountId,
      originalRequest: req,
    };
    this.quotes.set(stored.quoteId, stored);
    const { accountId: _a, originalRequest: _r, ...publicQuote } = stored;
    return publicQuote;
  }

  getStoredQuoteOrThrow(quoteId: string): StoredQuote {
    if (!this.writing) this.restore(this.store?.read());
    const q = this.quotes.get(quoteId);
    if (!q) throw new Error(`预估报价单不存在或已过期: ${quoteId}`);
    return q;
  }

  /** Synchronous catalog quote (offline unit-test fallback & local-openai zero-pool quote) */
  createQuote(raw: Partial<BillingQuoteRequest> & Pick<BillingQuoteRequest, "accountId" | "deviceFingerprint" | "kind" | "modelId">): BillingQuoteResponse {
    const req = BillingQuoteRequestSchema.parse(raw);
    const acc = this.getAccountOrThrow(req.accountId);

    const rule = MODEL_PRICING_CATALOG[req.modelId];
    if (!rule) throw new Error(`未注册的模型 ID: ${req.modelId}`);

    const warnings: string[] = [];
    const mult = rule.resolutionMultipliers[req.resolution] ?? 1.0;

    if (req.kind === "video_i2v" && req.resolution === "1080p") {
      warnings.push("1080p 视频消耗约为 720p 的 2.25 倍，建议试片阶段优先使用 720p");
    }
    const refCount = Math.max(req.referenceImageCount, req.referenceImageUrls.length);
    if (refCount > 9) {
      throw new Error(`参考图数量超限（当前 ${refCount} 张，上限 9 张），已在扣费前拦截`);
    }

    let estimatedPoints = 0;
    if (req.kind === "image" || req.kind === "llm_script") {
      estimatedPoints = Math.ceil(rule.basePoints * mult * req.imageCount);
    } else {
      const dur = req.durationSec ?? 5;
      estimatedPoints = Math.ceil(rule.basePoints * mult * dur);
    }

    return this.saveQuote(req, {
      providerResolved: rule.provider,
      pricingSource: rule.provider === "local-openai" ? "local_zero_pool" : "catalog_fallback",
      modelId: req.modelId,
      modelDisplayName: rule.displayName,
      kind: req.kind,
      aspectRatio: req.aspectRatio,
      resolution: req.resolution,
      durationSec: req.durationSec,
      referenceSummary: refCount > 0 ? `${refCount} 张参考图（全能参考模式）` : "无参考图（文生/纯参数）",
      estimatedPoints,
      currentBalancePoints: acc.availablePoints,
      sufficientBalance: acc.availablePoints >= estimatedPoints,
      warnings,
    });
  }

  holdCredits(raw: unknown): StoredHold {
    return this.transaction(() => this.holdCreditsUnsafe(raw));
  }

  private holdCreditsUnsafe(raw: unknown): StoredHold {
    const req = BillingHoldRequestSchema.parse(raw);
    const existing = this.idempotencyIndex.get(req.idempotencyKey);
    if (existing) {
      if (existing.accountId !== req.accountId || existing.quoteId !== req.quoteId) throw new Error("幂等键与报价单不匹配");
      return existing;
    }

    const quote = this.quotes.get(req.quoteId);
    if (!quote || quote.accountId !== req.accountId || Date.parse(quote.expiresAtIso) <= Date.now()) {
      throw new Error("预估报价单不存在或已失效，请重新预估积分后再确认提交");
    }

    const acc = this.getAccountOrThrow(req.accountId);
    if (acc.availablePoints < quote.estimatedPoints) {
      throw new Error(
        `账户可用积分不足（需 ${quote.estimatedPoints} 积分，当前可用 ${acc.availablePoints} 积分）`
      );
    }

    acc.availablePoints -= quote.estimatedPoints;
    acc.heldPoints += quote.estimatedPoints;

    const hold: StoredHold = {
      holdId: `hd_${randomUUID().slice(0, 12)}`,
      quoteId: quote.quoteId,
      accountId: acc.id,
      idempotencyKey: req.idempotencyKey,
      points: quote.estimatedPoints,
      modelId: quote.modelId,
      status: "held",
    };
    this.holds.set(hold.holdId, hold);
    this.idempotencyIndex.set(req.idempotencyKey, hold);
    return hold;
  }

  settleHold(raw: unknown) {
    return this.transaction(() => this.settleHoldUnsafe(raw));
  }

  private settleHoldUnsafe(raw: unknown) {
    const req = BillingSettleRequestSchema.parse(raw);
    const hold = this.holds.get(req.holdId);
    if (!hold) throw new Error(`未找到冻结记录: ${req.holdId}`);
    if (hold.status !== "held") return hold;

    const acc = this.getAccountOrThrow(hold.accountId);
    acc.heldPoints -= hold.points;

    if (req.outcome === "settled") {
      hold.status = "settled";
      hold.upstreamTaskId = req.upstreamTaskId;
      this.auditTrail.push({
        accountId: acc.id,
        holdId: hold.holdId,
        deltaPoints: -hold.points,
        availableAfter: acc.availablePoints,
        reason: `AI生成成功实扣 (${hold.modelId})`,
      });
    } else {
      hold.status = "refunded";
      acc.availablePoints += hold.points;
      this.auditTrail.push({
        accountId: acc.id,
        holdId: hold.holdId,
        deltaPoints: 0,
        availableAfter: acc.availablePoints,
        reason: `任务失败或拦截自动退回冻结积分: ${req.reason ?? "upstream_error"}`,
      });
    }
    return hold;
  }

  getAccountSnapshot(accountId: string) {
    const acc = this.getAccountOrThrow(accountId);
    return {
      accountId: acc.id,
      availablePoints: acc.availablePoints,
      heldPoints: acc.heldPoints,
      boundDevices: Array.from(acc.boundDevices),
      ledgerEntries: this.auditTrail.filter((e) => e.accountId === accountId),
    };
  }
}
