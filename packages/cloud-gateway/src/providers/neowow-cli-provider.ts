import {createHash} from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { BillingQuoteRequest } from "@platform/contracts";
import type { GatewayRuntimeConfig } from "../config.js";

const execFileAsync = promisify(execFile);

/**
 * Unforgeable internal capability token required to run any non-dry-run `neowow gen` command.
 * Even with this token, `config.neowowAllowPaidDispatch` MUST also be `true`.
 */
export const AUTHORIZED_PAID_DISPATCH_SYMBOL = Symbol("AUTHORIZED_PAID_NEOWOW_DISPATCH");

export interface NeowowStagingWorkspace {
  sessionId: string;
  imageNodeKey: string;
  videoNodeKey: string;
  audioNodeKey: string;
  createdAtIso: string;
}

export interface NeowowDryRunEstimate {
  points: number;
  originalPoints?: number;
  modelDisplayName: string;
  breakdown?: string;
  warnings: string[];
  upstreamBalancePoints: number;
  stagingSessionId: string;
  stagingNodeKey: string;
}

/**
 * Upstream Provider #2: Official Neowow Story-Canvas CLI Adapter (`neowow.mjs`)
 *
 * Strictly adheres to `neowow-canvas` rules:
 * - Zero fabricated HTTP requests: every operation runs through official `neowow.mjs`
 * - Zero-exception Paid Firewall: `gen` / `formal` without `--dry-run` is physically blocked
 *   unless BOTH `AUTHORIZED_PAID_DISPATCH_SYMBOL` AND `neowowAllowPaidDispatch === true` are present.
 */
export class NeowowCliProvider {
  private cachedCatalog: { expiresAt: number; data: unknown } | null = null;

  constructor(private readonly config: GatewayRuntimeConfig) {}

  isAvailable(): boolean {
    return Boolean(this.config.neowowCliMjsPath && fs.existsSync(this.config.neowowCliMjsPath));
  }

  private async runCli<T = Record<string, unknown>>(
    args: string[],
    paidAuthToken?: symbol
  ): Promise<{ stdoutJson: T; stderr: string }> {
    if (!this.config.neowowCliMjsPath) {
      throw new Error("未检测到本机 neowow.mjs CLI 路径，请配置 NEOWOW_CLI_MJS");
    }

    const isPaidGenCommand =
      (args[0] === "gen" && args[1] !== "history" && args.at(-1)!=="--dry-run");

    if (isPaidGenCommand) {
      if (paidAuthToken !== AUTHORIZED_PAID_DISPATCH_SYMBOL || !this.config.neowowAllowPaidDispatch) {
        throw new Error(
          "PAID_NEOWOW_CALL_BLOCKED: 未开启真实扣费投递开关或缺少用户二次报价确认令牌，已硬性拦截扣费请求！"
        );
      }
    }

    const mutation=["node","edge","project","folder"].includes(args[0])&&["create","update","delete","clone","rename","move"].includes(args[1]);
    const maxAttempts = isPaidGenCommand||mutation ? 1 : 3;
    let lastErr: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const { stdout, stderr } = await execFileAsync(
          process.execPath,
          [this.config.neowowCliMjsPath, ...args],
          {
            env: { ...process.env, NEOWOW_NO_UPDATE_CHECK: "1" },
            windowsHide:true,
            timeout: 90_000,
            maxBuffer: 16 * 1024 * 1024,
          }
        );

        const trimmed = stdout.trim();
        const lines = trimmed.split(/\r?\n/).filter(Boolean);
        const lastJsonLine = lines[lines.length - 1] ?? "{}";
        return {
          stdoutJson: JSON.parse(lastJsonLine) as T,
          stderr,
        };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransientTls =
          /socket disconnected|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed/i.test(msg);
        if (!isTransientTls || attempt === maxAttempts) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 900 * attempt));
      }
    }

    throw lastErr;
  }

  async listPublic(kind:"canvas"|"image"|"video"|"audio"|"text",language="zh_CN",videoMode="universal"){
    if(kind==="canvas")return (await this.runCli<any>(["project","list"])).stdoutJson.projects??[];
    if(kind==="image")return (await this.runCli<any>(["models","image"])).stdoutJson.models??[];
    if(kind==="video"){if(!["universal","extend","edit"].includes(videoMode))throw new Error("视频模式无效");return (await this.runCli<any>(["models","video",videoMode==="extend"?"--extend":videoMode==="edit"?"--edit":"--universal"])).stdoutJson.models??[];}
    if(kind==="audio"){
      if(!/^[a-z]{2}_[A-Z]{2}$/.test(language))throw new Error("音色语言参数无效");
      const data=(await this.runCli<any>(["models","voice","--language",language])).stdoutJson;
      return data.voices??data.models??[];
    }
    return {models:[],existingText:true,requiresModelConfigId:true,message:"官方CLI暂未提供文本模型目录；现成脚本可作为text节点写入画布，LLM生成需独立配置与真实报价"};
  }

  async createTextNode(sessionId:string,name:string,content:string,operationId:string){
    const result=(await this.runCli<any>(["node","create","-p",sessionId,"-t","text","--name",name,"--content",content,"--data",JSON.stringify({studioOperationId:operationId})])).stdoutJson;
    if(!result.nodeKey||result.results?.some((row:any)=>row.success===false))throw new Error("文本节点写入结果待核对，请查原节点，不会自动重建");return {nodeKey:String(result.nodeKey)};
  }
  async getTextNode(sessionId:string,nodeKey:string){return (await this.runCli<any>(["node","get",nodeKey,"-p",sessionId])).stdoutJson.node;}

  async whoami(): Promise<{
    userId: string;
    nickname: string;
    points: number;
    apiKeyMasked: string;
  }> {
    const { stdoutJson } = await this.runCli<Record<string, unknown>>(["whoami"]);
    return {
      userId: String(stdoutJson.userId ?? ""),
      nickname: String(stdoutJson.nickname ?? ""),
      points: Number(stdoutJson.points ?? 0),
      apiKeyMasked: String(stdoutJson.apiKey ?? ""),
    };
  }

  async fetchLiveCatalog(forceRefresh = false) {
    if (!forceRefresh && this.cachedCatalog && Date.now() < this.cachedCatalog.expiresAt) {
      return this.cachedCatalog.data;
    }

    const [videoUniversal, imageModels, zhVoices] = await Promise.all([
      this.runCli<{ models: Array<Record<string, unknown>> }>(["models", "video", "--universal"]),
      this.runCli<{ models: Array<Record<string, unknown>> }>(["models", "image"]),
      this.runCli<{ voices: Array<Record<string, unknown>> }>([
        "models",
        "voice",
        "--language",
        "zh_CN",
      ]),
    ]);

    const data = {
      videoUniversalModels: (videoUniversal.stdoutJson.models ?? []).map((m) => ({
        id: m.value,
        name: m.name,
        durationRange: m.durationRange,
        resolutions: m.resolutions,
        refVideoBilling: m.refVideoBilling,
      })),
      imageModels: (imageModels.stdoutJson.models ?? []).map((m) => ({
        id: m.model_name,
        name: m.model_display_name,
        supportedSizes: m.supported_sizes,
        supportTransparent: m.supportTransparent ?? false,
        outputFormats: m.outputFormats ?? [],
      })),
      zhVoicesSample: (zhVoices.stdoutJson.voices ?? []).slice(0, 12),
    };

    this.cachedCatalog = {
      expiresAt: Date.now() + 5 * 60 * 1000,
      data,
    };
    return data;
  }

  /**
   * Lazily creates (once) a 0-cost staging project & 3 placeholder nodes (`image`, `video`, `audio`)
   * so `neowow gen ... --dry-run` can query exact server-side `estimate.points` anytime!
   */
  async ensureStagingWorkspace(selectedSessionId?:string): Promise<NeowowStagingWorkspace> {
    fs.mkdirSync(this.config.stateDir, { recursive: true });
    const cacheFile = path.join(this.config.stateDir, selectedSessionId?"neowow_workspace_"+createHash("sha256").update(selectedSessionId).digest("hex").slice(0,20)+".json":"neowow_staging_workspace.json");
    if (fs.existsSync(cacheFile)) {
      return JSON.parse(fs.readFileSync(cacheFile, "utf8")) as NeowowStagingWorkspace;
    }

    const proj = selectedSessionId ? (await this.runCli(["project","get",selectedSessionId]), {stdoutJson:{sessionId:selectedSessionId}}) : await this.runCli<{ sessionId: string }>([
      "project",
      "create",
      "Studio_Gateway_Staging",
      "-d",
      "Platform Cloud Gateway Dry-Run & Dispatch Staging Canvas",
    ]);
    const sessionId = String(proj.stdoutJson.sessionId);

    const imgNode = await this.runCli<{ nodeKey: string }>([
      "node",
      "create",
      "-t",
      "image",
      "-p",
      sessionId,
      "--name",
      "Gateway_Image_Slot",
      "--x",
      "0",
      "--y",
      "0",
    ]);
    const vidNode = await this.runCli<{ nodeKey: string }>([
      "node",
      "create",
      "-t",
      "video",
      "-p",
      sessionId,
      "--name",
      "Gateway_Video_Universal_Slot",
      "--x",
      "380",
      "--y",
      "0",
    ]);
    const audNode = await this.runCli<{ nodeKey: string }>([
      "node",
      "create",
      "-t",
      "audio",
      "-p",
      sessionId,
      "--name",
      "Gateway_Audio_Seed_Slot",
      "--x",
      "760",
      "--y",
      "0",
    ]);

    const workspace: NeowowStagingWorkspace = {
      sessionId,
      imageNodeKey: imgNode.stdoutJson.nodeKey,
      videoNodeKey: vidNode.stdoutJson.nodeKey,
      audioNodeKey: audNode.stdoutJson.nodeKey,
      createdAtIso: new Date().toISOString(),
    };
    fs.writeFileSync(cacheFile, JSON.stringify(workspace, null, 2), "utf8");
    return workspace;
  }

  private buildGenCliArgs(
    req: BillingQuoteRequest,
    workspace: NeowowStagingWorkspace,
    isDryRun: boolean
  ): { args: string[]; targetNodeKey: string } {
    if(!/^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,299}$/.test(req.modelId)||req.prompt.trimStart().startsWith("--"))throw new Error("模型ID或提示词不能是CLI选项");
    if([...req.referenceImageUrls,...req.referenceAudioUrls,...(req.referenceVideoUrls??[])].some(value=>value.trimStart().startsWith("-")))throw new Error("参考素材不能是CLI选项");
    if (req.kind === "video_i2v") {
      // Universal is the default. Extend/edit are explicit user-selected modes.
      const dur = req.durationSec ?? 5;
      if(!Number.isInteger(dur))throw new Error("视频时长需为整数秒，不会自动取整");
      if(!["480p","720p","1080p"].includes(req.resolution))throw new Error("视频分辨率需为480p、720p或1080p");
      const res=req.resolution,mode=req.videoMode??"universal";
      if(mode!=="universal"&&!req.referenceVideoUrls.length)throw new Error("视频延长或编辑需要已上传的参考视频");
      if(mode==="edit"&&(req.referenceVideoUrls.length!==1||req.referenceImageUrls.length||req.referenceAudioUrls.length))throw new Error("视频编辑仅接受一段待编辑视频，请移除其他参考");
      if(mode==="edit"&&req.referenceDurationSec!==dur)throw new Error("视频编辑时长需与待编辑视频的实际秒数一致");
      const args = [
        "gen",
        "video",
        "-p",
        workspace.sessionId,
        "--node",
        workspace.videoNodeKey,
        mode==="extend"?"--extend":mode==="edit"?"--edit":"--universal",
        "--model",
        req.modelId,
        "--prompt",
        req.prompt || "商品主体保真微动态展示，柔和商业布光，禁止文字水印",
        "--ar",
        req.aspectRatio,
        "--resolution",
        res,
        "--duration",
        String(dur),
        "--refs-only",
      ];
      for (const refUrl of req.referenceImageUrls) {
        args.push("--ref", refUrl);
      }
      for(const refUrl of req.referenceVideoUrls??[])args.push(mode==="edit"?"--edit-video":"--ref-video",refUrl);
      for(const refUrl of req.referenceAudioUrls??[])args.push("--ref-audio",refUrl);
      if(req.referenceVideoUrls?.length&&mode!=="edit"){
        if(!req.referenceDurationSec)throw new Error("视频参考需要填写参考片段总秒数，供后端准确试算");
        args.push("--total-duration",String(req.referenceDurationSec));
      }
      if (isDryRun) args.push("--dry-run");
      return { args, targetNodeKey: workspace.videoNodeKey };
    }

    if (req.kind === "image") {
      if(!["1K","2K","4K"].includes(req.resolution))throw new Error("图片尺寸需为1K、2K或4K");
      if(["svg","gif"].includes(req.imageOutputFormat??"")&&req.resolution!=="1K")throw new Error("GIF和SVG使用1K尺寸，请重新核对规格");
      if(req.imageOutputFormat==="svg"&&(req.referenceImageUrls.length||req.imageCount!==1))throw new Error("SVG只支持1张纯文生图，不接受参考图片");
      const size=req.resolution;
      const args = [
        "gen",
        "image",
        "-p",
        workspace.sessionId,
        "--node",
        workspace.imageNodeKey,
        "--model",
        req.modelId,
        "--prompt",
        req.prompt || "商业产品干净背景图",
        "--ar",
        req.aspectRatio,
        "--size",
        size,
        "--quality",
        req.quality,
        "--refs-only",
      ];
      if (req.transparentBackground) args.push("--transparent");
      args.push("--output-format",req.imageOutputFormat??"jpeg","--numImages",String(req.imageCount));
      if(req.imageComplexity)args.push("--complexity",req.imageComplexity);
      for (const refUrl of req.referenceImageUrls) {
        args.push("--ref", refUrl);
      }
      if (isDryRun) args.push("--dry-run");
      return { args, targetNodeKey: workspace.imageNodeKey };
    }

    if (req.kind === "tts_clone") {
      const args = [
        "gen",
        "audio",
        "-p",
        workspace.sessionId,
        "--node",
        workspace.audioNodeKey,
        ...(req.audioEngine==="minimax"?["--sound",req.modelId]:["--engine","seed"]),
        "--text",
        req.prompt || "自然清晰普通话口播测试。",
        "--refs-only",
      ];
      if(req.audioEngine==="minimax"&&(req.referenceAudioUrls.length||req.referenceImageUrls.length))throw new Error("MiniMax音色模式不接受SeedAudio参考素材");
      if(req.referenceImageUrls.length>1||req.referenceImageUrls.length&&req.referenceAudioUrls.length)throw new Error("SeedAudio仅接受1张参考图或最多3段参考音频，二者互斥");
      for (const audioUrl of req.referenceAudioUrls)args.push("--ref-audio",audioUrl);
      for (const imageUrl of req.referenceImageUrls)args.push("--ref-image",imageUrl);
      if (isDryRun) args.push("--dry-run");
      return { args, targetNodeKey: workspace.audioNodeKey };
    }

    throw new Error(`Neowow provider does not handle kind="${req.kind}"`);
  }

  /**
   * Executes a 100% free `--dry-run` against Neowow backend to retrieve exact `estimate.points`!
   */
  async quoteViaLiveDryRun(req: BillingQuoteRequest): Promise<NeowowDryRunEstimate> {
    const [profile, workspace] = await Promise.all([
      this.whoami(),
      this.ensureStagingWorkspace(req.canvasSessionId),
    ]);

    const { args, targetNodeKey } = this.buildGenCliArgs(req, workspace, true);
    const { stdoutJson, stderr } = await this.runCli<{
      estimate?: { points?: number; originalPoints?: number; breakdown?: string; note?: string;source?:string };
      model?: { displayName?: string; modelName?: string };
    }>(args);

    const points = Number(stdoutJson.estimate?.points);
    if(typeof stdoutJson.estimate?.points!=="number"||!Number.isSafeInteger(points)||points<0)throw new Error("CLI没有返回有效预估积分，停止报价");
    if(req.kind==="video_i2v"&&stdoutJson.estimate?.source!=="server")throw new Error("视频预估不是后端实扣口径，请重新试算；禁止本地估算替代");
    const warnings: string[] = [];
    if (req.kind === "video_i2v" && req.resolution === "1080p") {
      warnings.push("1080p 视频单价显著高于 720p，建议试片确认构图后再出高清");
    }
    for (const line of stderr.split(/\r?\n/)) {
      if (line.includes("[gen] 警告") || line.includes("[warn]")) {
        warnings.push(line.trim());
      }
    }

    return {
      points,
      originalPoints: stdoutJson.estimate?.originalPoints,
      modelDisplayName: stdoutJson.model?.displayName ?? req.modelId,
      breakdown: stdoutJson.estimate?.breakdown ?? stdoutJson.estimate?.note,
      warnings,
      upstreamBalancePoints: profile.points,
      stagingSessionId: workspace.sessionId,
      stagingNodeKey: targetNodeKey,
    };
  }

  async uploadLocalAsset(localFilePath: string): Promise<{ url: string; reused: boolean }> {
    const { stdoutJson } = await this.runCli<{ url: string; reused: boolean }>([
      "upload",
      path.resolve(localFilePath),
    ]);
    return { url: stdoutJson.url, reused: Boolean(stdoutJson.reused) };
  }

  /**
   * Submits a PAID job ONLY after quote confirmation + wallet hold + explicit `AUTHORIZED_PAID_DISPATCH_SYMBOL`.
   */
  async submitConfirmedJob(
    req: BillingQuoteRequest,
    paidAuthToken: symbol
  ): Promise<{ taskId: string; sessionId: string; nodeKey: string }> {
    const workspace = await this.ensureStagingWorkspace(req.canvasSessionId);
    const { args, targetNodeKey } = this.buildGenCliArgs(req, workspace, false);
    const { stdoutJson } = await this.runCli<{ taskId: string }>(args, paidAuthToken);
    return {
      taskId: stdoutJson.taskId,
      sessionId: workspace.sessionId,
      nodeKey: targetNodeKey,
    };
  }

  async pollTaskOnce(taskId: string, sessionId: string): Promise<{
    status: string;
    resultUrls: string[];
    errorMessage?: string;
    queuedByConcurrencyLimit?: boolean;
    aheadCount?: number;
  }> {
    const { stdoutJson } = await this.runCli<{
      tasks?: Array<{
        status: string;
        resultData?: string[];
        errorMessage?: string;
        queuedByConcurrencyLimit?: boolean;
        aheadCount?: number;
      }>;
    }>(["poll", taskId, "--once", "--apply", "-p", sessionId]);

    const t = stdoutJson.tasks?.[0];
    if(!t)throw new Error("平台没有返回原任务，请核对任务号与画布");
    return {
      status: t?.status ?? "PENDING",
      resultUrls: t?.resultData ?? [],
      errorMessage: t?.errorMessage,
      queuedByConcurrencyLimit: t?.queuedByConcurrencyLimit,
      aheadCount: t?.aheadCount,
    };
  }
}
