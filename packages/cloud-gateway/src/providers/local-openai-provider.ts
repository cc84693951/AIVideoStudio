import {assertScriptModel} from "@platform/contracts";
import { z } from "zod";
import {
  GeneratedScriptSchema,
  PublishMaterialSchema,
  scriptGuidance,
  VoiceIdSchema,
} from "@platform/contracts";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  ImageGenerateRequest,
  ScriptGenerateRequest,
} from "@platform/contracts";
import type { GatewayRuntimeConfig } from "../config.js";

export interface LocalModelEntry {
  id: string;
  ownedBy: string;
  inferredKind: "llm_script" | "image";
}

export interface StructuredScriptResult {
  provider: "local-openai";
  modelUsed: string;
  goldenHook: { headline: string; narration: string };
  shots: Array<{
    key: string;
    headline: string;
    badgeText: string;
    narration: string;
    durationSec: number;
    voice?: z.infer<typeof VoiceIdSchema>;
    speaker?: string;
    stockQuery?: string;
  }>;
  closingCta: { headline: string; narration: string };
}

export interface LocalImageResult {
  provider: "local-openai";
  modelUsed: string;
  imageUrl?: string;
  savedFilePath?: string;
  imageDataUrl?: string;
}

/**
 * Upstream Provider #1: Local OpenAI-Compatible Gateway (`http://127.0.0.1:3000/v1`)
 * Handles `llm_script` (e.g. `gpt-6` / `gpt-6-mini`) and `image` (`gpt-image-2.6`) at zero Neowow credit cost.
 */
export class LocalOpenAiProvider {
  constructor(private readonly config: GatewayRuntimeConfig) {}

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.config.localOpenAiApiKey) {
      headers.Authorization = `Bearer ${this.config.localOpenAiApiKey}`;
      headers["api-key"] = this.config.localOpenAiApiKey;
    }
    return headers;
  }

  async listModels(): Promise<LocalModelEntry[]> {
    const res = await fetch(`${this.config.localOpenAiBaseUrl}/models`, {
      method: "GET",
      headers: this.buildHeaders(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(
        `Local OpenAI gateway /models returned HTTP ${res.status}`,
      );
    }
    const payload = (await res.json()) as {
      data?: Array<{ id: string; owned_by?: string; type?: string }>;
    };
    return (payload.data ?? []).map((m) => ({
      id: m.id,
      ownedBy: m.owned_by ?? "local",
      inferredKind:
        m.type === "image" || m.id.includes("image") ? "image" : "llm_script",
    }));
  }

  async generateStructuredScript(
    req: ScriptGenerateRequest,
  ): Promise<StructuredScriptResult> {
    const model = req.modelId || this.config.localFastScriptModel;
    const systemPrompt = [
      "你是专业短视频编导。请只输出合法 JSON 对象，不要输出 Markdown 代码块或任何解释。",
      scriptGuidance(req.direction),
      "每个镜头的 description 描述可见的人物、物体与动作，说明谁在什么环境做什么，不把画面意图或标题当作画面描述。",
      "每个 shots 镜头输出 stockQuery：2到8个英文单词的画面素材检索词，描述可见的人物、物体或场景。不要使用抽象宣传语。",
      "如果给出 referenceStructure，沿用参考的节奏和信息组织方式，为当前商品或主题重写新脚本，只使用当前事实资料。参考中的品牌、价格、参数和宣传结论不属于当前商品事实。",
      "按创作方向选择叙事结构、镜头和开场方式。受众价格区间只用于定位，禁止用作商品成交价。",
      "对话风格按说话人拆分镜头，每镜只出现一个说话人的台词。shots 可返回 speaker 和 voice。女声使用 zh-CN-XiaoxiaoNeural 或 zh-CN-XiaoyiNeural，男声使用 zh-CN-YunxiNeural、zh-CN-YunjianNeural 或 zh-CN-YunyangNeural。对话轮流使用不同角色和对应音色。",
      req.scenario === "commerce"
        ? "场景：电商商品带货短视频。严禁出现《广告法》绝对化用语（如全网最低、第一、国家级、顶级），且只能使用用户提供的真实参数数字，严禁编造任何未给出的容量/续航/价格数字。"
        : "场景：用户给定主题的短视频，按所选主题风格组织内容。只使用提供的事实数字。",
      '输出 JSON 格式：{"goldenHook":{"headline":"<=10字主标题","narration":"2.5秒口播"},"shots":[{"key":"s1","headline":"<=10字标题","badgeText":"参数角标","narration":"3秒口播","durationSec":3.2}],"closingCta":{"headline":"<=10字收尾","narration":"2.5秒行动号召"}}',
    ].join("\n");

    const userPrompt = JSON.stringify({
      subject: req.productOrTopicName,
      creativeDirection: req.direction,
      verifiedFacts: req.coreFacts,
      targetDurationSec: req.targetDurationSec,
    });

    const completion = await this.completeJson(
      systemPrompt,
      userPrompt,
      model,
    );
    const parsed = GeneratedScriptSchema.parse(completion.value);
    return {
      provider: "local-openai",
      modelUsed: completion.modelUsed,
      goldenHook: parsed.goldenHook,
      shots: parsed.shots,
      closingCta: parsed.closingCta,
    };
  }

  async completeJson(
    systemPrompt: string,
    userPrompt: string | Array<{type:"text";text:string}|{type:"image_url";image_url:{url:string}}>,
    model: string,
  ) {
    assertScriptModel(this.config.localOpenAiBaseUrl,model,this.config.localOpenAiApiKey);
    const res = await fetch(
      `${this.config.localOpenAiBaseUrl}/chat/completions`,
      {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model,
          temperature: 0.4,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(45000),
      },
    );

    const rawText = await res.text();
    if (!res.ok) {
      let available="";if([400,404,422].includes(res.status)&&/model/i.test(rawText)){try{const entries=await this.listModels();available=entries.length?" 可用模型："+entries.map(entry=>entry.id).slice(0,12).join(", "):"";}catch{}}if(this.config.localOpenAiApiKey)available=available.split(this.config.localOpenAiApiKey).join("[redacted]");
      throw new Error(
        `Local LLM script error (${res.status}): ${(this.config.localOpenAiApiKey?rawText.split(this.config.localOpenAiApiKey).join("[redacted]"):rawText).slice(0,300)}${available}`,
      );
    }

    const data = JSON.parse(rawText) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content ?? "";
    const withoutReasoning = rawContent
      .replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, "")
      .replace(/<\/?escape>/gi, "")
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const firstBrace = withoutReasoning.indexOf("{");
    const lastBrace = withoutReasoning.lastIndexOf("}");
    const jsonSlice =
      firstBrace >= 0 && lastBrace > firstBrace
        ? withoutReasoning.slice(firstBrace, lastBrace + 1)
        : withoutReasoning;

    return {
      value: JSON.parse(jsonSlice) as unknown,
      modelUsed: data.model ?? model,
    };
  }

  async generatePublishMaterial(raw: unknown) {
    const request = z
      .object({
        title: z.string().min(1).max(300),
        platform: z.enum([
          "抖音",
          "快手",
          "小红书",
          "视频号",
          "TikTok",
          "Reels",
          "Shorts",
        ]),
        transcript: z.string().min(1).max(20000),
      })
      .parse(raw);
    const completion = await this.completeJson(
      "为指定平台制作视频发布物料。只引用当前标题和口播中已有事实，不新增价格、参数或用户评价。" +
        "只返回 JSON 对象，字段为 title、titles（三个标题）、hashtags（字符串数组）、coverText、interactionGuide、description、caption、commentKit（pinned置顶问答、objections数组每项q和a、notice为商品信息与价格以店铺页面为准）。" +
        "抖音突出开场钩子与评论互动，快手使用自然口语，小红书突出关键词与收藏价值。" +
        "视频号适合清楚完整的主题表达。TikTok、Reels、Shorts 依据内容语言和受众组织简洁标题与标签。",
      JSON.stringify(request),
      this.config.localFastScriptModel,
    );
    return PublishMaterialSchema.refine(
      (value) => value.title.trim().length > 0,
      "发布标题不能为空",
    ).parse(completion.value);
  }

  async generateImage(req: ImageGenerateRequest): Promise<LocalImageResult> {
    const model = req.modelId || this.config.localDefaultImageModel;
    const body: Record<string, unknown> = {
      model,
      prompt: req.prompt,
      size: req.size,
      n: 1,
    };
    if (req.transparentBackground) {
      body.background = "transparent";
    }

    const res = await fetch(
      `${this.config.localOpenAiBaseUrl}/images/generations`,
      {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120000),
      },
    );

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(
        `Local image generation error (${res.status}): ${(this.config.localOpenAiApiKey?rawText.split(this.config.localOpenAiApiKey).join("[redacted]"):rawText).slice(0,300)}`,
      );
    }

    const parsed = JSON.parse(rawText) as {
      data?: Array<{ url?: string; b64_json?: string }>;
    };
    const item = parsed.data?.[0];
    if (!item) {
      throw new Error("Local image gateway returned empty data[]");
    }

    let savedFilePath: string | undefined;
    if (item.b64_json) {
      const imgDir = path.join(this.config.stateDir, "generated_images");
      fs.mkdirSync(imgDir, { recursive: true });
      savedFilePath = path.join(imgDir, `img_${randomUUID().slice(0, 8)}.png`);
      fs.writeFileSync(savedFilePath, Buffer.from(item.b64_json, "base64"));
    }

    return {
      provider: "local-openai",
      modelUsed: model,
      imageUrl: item.url,
      savedFilePath,
      imageDataUrl:
        req.returnImageData && item.b64_json
          ? "data:image/png;base64," + item.b64_json
          : undefined,
    };
  }
}
