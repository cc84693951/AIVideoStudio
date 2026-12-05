import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
// Startup can precede the local service; only reads are retried.
export async function readLocalJson<T = any>(path: string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    let response: Response;
    try { response = await fetch(SIDECAR_BASE + path, { signal }); }
    catch (error) {
      if (signal?.aborted) throw error;
      if (attempt >= 29) throw new Error("本地工作台尚未连接，请稍后重试");
      await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(signal?.reason); };
        const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, 500);
        signal?.addEventListener("abort", abort, { once: true });
      });
      continue;
    }
    const value = await response.json();
    if (!response.ok) throw new Error(value.error ?? "读取本机数据失败");
    return value as T;
  }
}
