import {writeProtectedModelSettings} from "./protected-model-settings.js";
import {normalizeModelBaseUrl} from "@platform/contracts";
import path from "node:path";
import { z } from "zod";
import type { GatewayRuntimeConfig } from "./config.js";
import { LocalOpenAiProvider } from "./providers/local-openai-provider.js";

export const ModelSettingsSchema = z
  .object({
    localOpenAiBaseUrl: z
      .string()
      .url()
      .transform(normalizeModelBaseUrl),
    localFastScriptModel: z.string().trim().min(1).max(160),
    localDefaultScriptModel: z.string().trim().min(1).max(160),
    localOpenAiApiKey: z.string().max(8192).optional(),
  })
  .strict();

export function publicModelSettings(config: GatewayRuntimeConfig) {
  return {
    localOpenAiBaseUrl: config.localOpenAiBaseUrl,
    localFastScriptModel: config.localFastScriptModel,
    localDefaultScriptModel: config.localDefaultScriptModel,
    hasKey: Boolean(config.localOpenAiApiKey),
  };
}
export function saveModelSettings(config: GatewayRuntimeConfig, raw: unknown) {
  const settings = ModelSettingsSchema.parse(raw);
  const stored = {
    ...settings,
    localOpenAiBaseUrl: normalizeModelBaseUrl(settings.localOpenAiBaseUrl),
    localOpenAiApiKey:
      settings.localOpenAiApiKey === undefined
        ? normalizeModelBaseUrl(settings.localOpenAiBaseUrl) ===
          normalizeModelBaseUrl(config.localOpenAiBaseUrl)
          ? config.localOpenAiApiKey
          : ""
        : settings.localOpenAiApiKey,
  };
  writeProtectedModelSettings(path.join(config.stateDir,"model-settings.json"),stored);
  Object.assign(config, stored);
  return publicModelSettings(config);
}
export async function testModelSettings(config: GatewayRuntimeConfig) {
  const provider = new LocalOpenAiProvider(config);
  const models = await provider.listModels();
  return { connected: true, models };
}
