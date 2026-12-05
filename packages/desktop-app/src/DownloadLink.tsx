import type { ComponentProps } from "react";
import { SIDECAR_BASE } from "./runtime-endpoints";
export function studioDownloadUrl(href: string | undefined) {
  if (!href) return href;
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== new URL(SIDECAR_BASE).origin) return href;
    if (/^\/api\/(?:files|output)\//.test(url.pathname) || url.pathname === "/v1/delivery/video" || /^\/api\/project\/[^/]+\/subtitle$/.test(url.pathname)) {
      url.searchParams.set("download", "1");
      return url.href;
    }
  } catch { /* An unsupported link keeps its original browser behavior. */ }
  return href;
}
export function DownloadLink({ href, download = true, ...props }: ComponentProps<"a">) {
  return <a {...props} href={download === false ? href : studioDownloadUrl(href)} download={download}/>;
}
