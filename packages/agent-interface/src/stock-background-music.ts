import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { TimelineSpec } from "@platform/contracts";
import { StockMediaService } from "./stock-media.js";
import { studioStateRoot } from "./studio-paths.js";

export interface MusicSelection { source: "existing" | "disabled" | "jamendo" | "wikimedia" | "local-fallback"; file?: string; cached?: boolean; note?: string }
const queries = { upbeat: "upbeat instrumental music", warm_lifestyle: "acoustic instrumental music", tech_pulse: "electronic instrumental music", cinematic_focus: "cinematic instrumental music" };
function inside(root: string, file: string) { const relative = path.relative(root, file); return relative && !relative.startsWith("..") && !path.isAbsolute(relative); }
const inflight = new Map<string, Promise<MusicSelection>>();
export async function selectStockBackgroundMusic(timeline: TimelineSpec, options: { timeoutMs?: number; service?: StockMediaService } = {}): Promise<MusicSelection> {
  if (timeline.bgmMood === "none" || timeline.bgmVolume <= 0) return { source: "disabled" };
  if (timeline.bgmFilePath) return { source: "existing", file: timeline.bgmFilePath };
  const stockRoot = path.resolve(studioStateRoot(), "stock"), cacheFile = path.join(stockRoot, "music-" + timeline.bgmMood + ".json");
  const previous = inflight.get(cacheFile); if (previous) return previous;
  const operation = (async (): Promise<MusicSelection> => {
    try {
      const cached = JSON.parse(await fs.readFile(cacheFile, "utf8"));
      if (["jamendo", "wikimedia"].includes(cached.source) && typeof cached.file === "string" && inside(stockRoot, cached.file)) {
        const metadata = JSON.parse(await fs.readFile(path.join(path.dirname(cached.file), "attribution.json"), "utf8"));
        const stat = await fs.stat(cached.file);
        if (metadata.provider === cached.source && /^https?:\/\/creativecommons\.org\/licenses\/by\/[\d.]+\/?$/i.test(metadata.licenseUrl) && stat.isFile() && stat.size > 0)
          return { source: cached.source, file: cached.file, cached: true };
      }
    } catch { /* Missing or obsolete music is resolved through the catalog again. */ }
    const stock = options.service ?? new StockMediaService();
    const signal = AbortSignal.timeout(options.timeoutMs ?? 20000);
    try {
      const status = stock.status();
      const sources = (["jamendo", "wikimedia"] as const).filter(id => status.some(item => item.id === id && item.configured));
      for (const provider of sources) {
        if (signal.aborted) break;
        try {
          const results = await stock.search({ provider, type: "audio", query: queries[timeline.bgmMood as keyof typeof queries] ?? "instrumental background music" }, signal);
          for (const result of results.slice(0, 2)) {
            if (signal.aborted) break;
            try {
              const downloaded = await stock.download({ id: result.id }, signal);
              const selection: MusicSelection = { source: provider, file: downloaded.file, cached: false };
              await fs.mkdir(stockRoot, { recursive: true });
              const temporary = cacheFile + "." + randomUUID() + ".tmp";
              try { await fs.writeFile(temporary, JSON.stringify(selection), { flag: "wx" }); await fs.rename(temporary, cacheFile); }
              finally { await fs.unlink(temporary).catch(() => {}); }
              return selection;
            } catch { /* A bad file can fall back to another eligible track. */ }
          }
        } catch { /* Missing catalog results do not prevent local rendering. */ }
      }
      return { source: "local-fallback", note: "免费音乐未取得，使用本地合成配乐" };
    } finally { if (!options.service) stock.close(); }
  })();
  inflight.set(cacheFile, operation);
  try { return await operation; } finally { if (inflight.get(cacheFile) === operation) inflight.delete(cacheFile); }
}
