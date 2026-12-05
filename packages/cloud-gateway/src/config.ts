import {readProtectedModelSettings} from "./protected-model-settings.js";
import {normalizeModelBaseUrl} from "@platform/contracts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PKG_SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
export const MONOREPO_ROOT = path.resolve(PKG_SRC_DIR, "../../..");
export const GATEWAY_STATE_DIR = process.env.STUDIO_GATEWAY_STATE_ROOT??path.join(MONOREPO_ROOT, ".gateway_state");

function loadDotEnvIfPresent(envPath: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return parsed;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, "");
    parsed[key] = val;
  }
  return parsed;
}

function discoverNeowowMjsPath(configured?: string): string | null {
  const home = os.homedir();
  const candidates = [
    configured,
    path.join(home, ".agents/skills/neowow-canvas/bin/neowow.mjs"),
    path.join(home, ".gemini/config/skills/neowow-canvas/bin/neowow.mjs"),
    path.join(home, ".neowow/bin/neowow.mjs"),
  ].filter((x): x is string => Boolean(x));

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

export function redactSecret(secret: string): string {
  if (!secret) return "(unset)";
  if (secret.length <= 10) return "***";
  return `${secret.slice(0, 6)}…${secret.slice(-4)}`;
}

export interface GatewayRuntimeConfig {
  localOpenAiBaseUrl: string;
  localOpenAiApiKey: string;
  localDefaultScriptModel: string;
  localFastScriptModel: string;
  localDefaultImageModel: string;
  neowowCliMjsPath: string | null;
  neowowAllowPaidDispatch: boolean;
  neowowMaxPointsPerTask?: number;
  stateDir: string;
}

export function loadGatewayConfig(overrides: Partial<GatewayRuntimeConfig> = {}): GatewayRuntimeConfig {
  const fileEnv = process.env.STUDIO_BUNDLED_RUNTIME ? {} : loadDotEnvIfPresent(path.join(MONOREPO_ROOT, ".env"));
  const get = (k: string, fallback = "") => process.env[k] ?? fileEnv[k] ?? fallback;

  const settingsFile = path.join(overrides.stateDir ?? GATEWAY_STATE_DIR, "model-settings.json");
  const saved=readProtectedModelSettings(settingsFile);

  const neowowCliMjsPath =
    overrides.neowowCliMjsPath !== undefined
      ? overrides.neowowCliMjsPath
      : discoverNeowowMjsPath(get("NEOWOW_CLI_MJS"));

  return {
    localOpenAiBaseUrl: normalizeModelBaseUrl(overrides.localOpenAiBaseUrl ?? saved.localOpenAiBaseUrl ?? get("LOCAL_OPENAI_BASE_URL", "http://127.0.0.1:3000/v1")),
    localOpenAiApiKey: overrides.localOpenAiApiKey ?? saved.localOpenAiApiKey ?? get("LOCAL_OPENAI_API_KEY", ""),
    localDefaultScriptModel: overrides.localDefaultScriptModel ?? saved.localDefaultScriptModel ?? get("LOCAL_DEFAULT_SCRIPT_MODEL", "gpt-6"),
    localFastScriptModel: overrides.localFastScriptModel ?? saved.localFastScriptModel ?? get("LOCAL_FAST_SCRIPT_MODEL", "gpt-6-mini"),
    localDefaultImageModel: overrides.localDefaultImageModel ?? get("LOCAL_DEFAULT_IMAGE_MODEL", "gpt-image-2.6"),
    neowowCliMjsPath,
    neowowAllowPaidDispatch:
      overrides.neowowAllowPaidDispatch ?? get("NEOWOW_ALLOW_PAID_DISPATCH", "0") === "1",
    stateDir: overrides.stateDir ?? GATEWAY_STATE_DIR,
  };
}
