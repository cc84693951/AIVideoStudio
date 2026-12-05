import * as http from "node:http";
import { execFileSync } from "node:child_process";
import path from "node:path";

interface WindowsProxy { enabled?: number; server?: string; bypass?: string }
export interface ProxyEnvironment { HTTP_PROXY?: string; HTTPS_PROXY?: string; NO_PROXY?: string; http_proxy?: string; https_proxy?: string; no_proxy?: string }
function proxyUrl(value: string | undefined) {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.includes("://") ? value.trim() : "http://" + value.trim());
    return ["http:", "https:"].includes(url.protocol) && url.hostname && url.pathname === "/" && !url.search && !url.hash ? url.href : undefined;
  } catch { return undefined; }
}
export function resolveProxyEnvironment(env: ProxyEnvironment, windows?: WindowsProxy): ProxyEnvironment {
  const result: ProxyEnvironment = { ...env };
  // An explicitly configured process proxy takes priority over the desktop proxy.
  if (!(env.http_proxy || env.HTTP_PROXY || env.https_proxy || env.HTTPS_PROXY) && windows?.enabled === 1) {
    const server = windows.server?.trim() ?? "";
    const pairs = Object.fromEntries(server.split(";").map(item => item.trim().split("=", 2)).filter(pair => pair.length === 2));
    const shared = server.includes("=") ? undefined : proxyUrl(server);
    result.HTTP_PROXY = proxyUrl(pairs.http) ?? shared;
    result.HTTPS_PROXY = proxyUrl(pairs.https) ?? shared;
  }
  const bypass = [env.no_proxy ?? env.NO_PROXY ?? "", ...(windows?.enabled === 1 ? (windows.bypass ?? "").split(";").filter(item => item !== "<local>" && !/[\s=]/.test(item)).map(item => item.replace(/^\*\./, ".")) : [])];
  // Private local IPC, credentials and local models must never be sent to a proxy.
  result.NO_PROXY = [...new Set([...bypass.join(",").split(",").map(item => item.trim()).filter(Boolean), "localhost", "127.0.0.1", "::1", "[::1]"])].join(",");
  result.no_proxy = result.NO_PROXY;
  return result;
}
export function readWindowsProxy(): WindowsProxy | undefined {
  if (process.platform !== "win32") return undefined;
  try {
    const powershell = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$p=Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction Stop;@{enabled=$p.ProxyEnable;server=$p.ProxyServer;bypass=$p.ProxyOverride}|ConvertTo-Json -Compress";
    return JSON.parse(execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 8000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).replace(/^\uFEFF/, ""));
  } catch { return undefined; }
}
let configured = false;
export function configureNetworkProxy() {
  if (configured) return;
  const explicit = process.env.http_proxy || process.env.HTTP_PROXY || process.env.https_proxy || process.env.HTTPS_PROXY;
  const windows = !explicit && process.env.STUDIO_USE_SYSTEM_PROXY !== "0" ? readWindowsProxy() : undefined;
  const proxy = resolveProxyEnvironment(process.env, windows);
  if (proxy.HTTP_PROXY || proxy.HTTPS_PROXY || proxy.http_proxy || proxy.https_proxy) {
    const configure = (http as unknown as { setGlobalProxyFromEnv?: (env: ProxyEnvironment) => () => void }).setGlobalProxyFromEnv;
    if (!configure) throw new Error("使用系统代理需要Node.js 24.14或更新版本，请使用随桌面程序提供的运行环境");
    for (const [key, value] of Object.entries(proxy)) if (value !== undefined) process.env[key] = value;
    process.env.NODE_USE_ENV_PROXY = "1";
    configure(proxy);
  }
  configured = true;
}
