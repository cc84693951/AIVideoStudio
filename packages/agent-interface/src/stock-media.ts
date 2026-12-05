import {softwareH264Options} from "../../core-renderer/src/h264-software.js";
import { searchLocalLibrary, projectLibraryFiles } from "./local-library.js";
import { StockSettingsStore } from "./stock-settings.js";
import { searchKeyedStock } from "./stock-providers.js";
import { studioStateRoot } from "./studio-paths.js";
import {
  STOCK_PROVIDERS,
  STOCK_PROVIDER_IDS,
  STOCK_SOURCE_IDS,
  TimelineSpecSchema,
} from "@platform/contracts";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile, unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { z } from "zod";

const run = promisify(execFile);
const searchSchema = z.object({
  query: z.string().trim().min(1).max(160),
  provider: z.enum(STOCK_PROVIDER_IDS),
  type: z.enum(["image", "video", "audio"]),
  creator: z.string().max(200).optional(),
});
export interface StockItem {
  id: string;
  title: string;
  creator: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  thumbnail?: string;
  url: string;
  type: "image" | "video" | "audio";
  provider: string;
  width?: number;
  height?: number;
}
interface CommonsMediaInfo {
  url: string;
  descriptionurl: string;
  thumburl?: string;
  width?: number;
  height?: number;
  mime?: string;
  derivatives?: { src: string; type?: string; width?: number; height?: number }[];
  extmetadata?: Record<string, { value: string }>;
}
function plain(value = "") {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}
async function json(url: URL, signal?: AbortSignal) {
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    headers: { "User-Agent": "AIVideoStudio/0.2 (local video authoring)" },
  });
  if (!response.ok)
    throw new Error(
      "素材服务返回 " + response.status + "，请稍后重试或切换素材源",
    );
  return response.json();
}
export class StockMediaService {
  private readonly results = new Map<string, StockItem>();

  private settings: StockSettingsStore | undefined;
  private config() {
    return (this.settings ??= new StockSettingsStore());
  }
  status() {
    return this.config().status();
  }
  saveSettings(raw: unknown) {
    return this.config().save(raw);
  }
  close() {
    this.settings?.close();
  }
  async searchAll(raw: unknown): Promise<{ results: StockItem[]; errors: { provider: string; error: string }[] }> {
    const request = searchSchema.omit({ provider: true }).extend({
      limit: z.coerce.number().int().min(1).max(100).default(60),
    }).parse(raw);
    const providers = this.status().filter(item => item.configured &&
      (item.types as readonly string[]).includes(request.type))
      .sort((a, b) => Number(a.key) - Number(b.key));
    const settled = await Promise.allSettled(providers.map(item =>
      this.search({ ...request, provider: item.id })));
    return {
      results: settled.flatMap(item => item.status === "fulfilled" ? item.value : [])
        .sort((a, b) => Number(STOCK_PROVIDERS.find(p => p.id === a.provider)?.key ?? true) - Number(STOCK_PROVIDERS.find(p => p.id === b.provider)?.key ?? true) ||
          Number(Boolean(b.width && b.height && b.height > b.width)) - Number(Boolean(a.width && a.height && a.height > a.width)))
        .slice(0, request.limit),
      errors: settled.flatMap((item, index) => item.status === "rejected"
        ? [{ provider: providers[index].id, error: String(item.reason) }] : []),
    };
  }
  async search(raw: unknown, signal?: AbortSignal): Promise<StockItem[]> {
    if ((raw as { provider?: string } | null)?.provider === "all")
      return (await this.searchAll(raw)).results;
    const request = searchSchema.parse(raw);
    let results: StockItem[];
    if (request.provider === "openverse") {
      if (request.type === "video")
        throw new Error(
          "Openverse 支持图片与音频，视频请使用 Wikimedia Commons",
        );
      const url = new URL(
        "https://api.openverse.org/v1/" +
          (request.type === "audio" ? "audio/" : "images/"),
      );
      url.search = new URLSearchParams({
        q: request.query,
        page_size: "12",
        license: request.type === "audio" ? "by" : "by,by-sa,cc0,pdm",
        mature: "false",
        ...(request.creator ? { creator: request.creator } : {}),
      }).toString();
      const data = (await json(url, signal)) as {
        results?: {
          title?: string;
          creator?: string;
          license: string;
          license_url: string;
          foreign_landing_url: string;
          thumbnail?: string;
          url: string;
          width?: number;
          height?: number;
        }[];
      };
      results = (data.results ?? [])
        .filter((item) => request.type==="audio"?item.license==="by":["by", "by-sa", "cc0", "pdm"].includes(item.license))
        .map((item) => ({
          id: randomUUID(),
          title: item.title ?? request.query,
          creator: item.creator ?? "",
          license: item.license,
          licenseUrl: item.license_url,
          sourceUrl: item.foreign_landing_url,
          thumbnail: item.thumbnail,
          url: item.url,
          type: request.type,
          provider: "openverse",
          width: item.width,
          height: item.height,
        }));
    } else if (request.provider === "wikimedia") {
      const url = new URL("https://commons.wikimedia.org/w/api.php");
      const type = { image: "bitmap", video: "video", audio: "audio" }[
        request.type
      ];
      url.search = new URLSearchParams({
        action: "query",
        format: "json",
        generator: "search",
        gsrnamespace: "6",
        gsrlimit: "12",
        gsrsearch: request.query + " filetype:" + type,
        ...(request.type === "video" ? {
          prop: "videoinfo", viprop: "url|extmetadata|mediatype|size|mime|derivatives", viurlwidth: "400",
        } : { prop: "imageinfo", iiprop: "url|extmetadata|mediatype|size", iiurlwidth: "400" }),
      }).toString();
      const data = (await json(url, signal)) as {
        query?: {
          pages?: Record<
            string,
            {
              title: string;
              imageinfo?: CommonsMediaInfo[];
              videoinfo?: CommonsMediaInfo[];
            }
          >;
        };
      };
      results = Object.values(data.query?.pages ?? {}).flatMap((page) => {
        const image = (request.type === "video" ? page.videoinfo : page.imageinfo)?.[0];
        if (!image) return [];
        const metadata = image.extmetadata ?? {};
        const license = plain(metadata.LicenseShortName?.value);
        if (!/^(CC BY(?:-SA)? [\d.]+|CC0|Public domain)$/i.test(license))
          return [];
        if (request.type === "audio" && !/^CC BY [\d.]+$/i.test(license))
          return [];
        const creator = plain(metadata.Artist?.value);
        if (request.creator && creator !== request.creator) return [];
        const video = request.type === "video" ? (image.derivatives ?? []).filter(item =>
          /^(?:https?:)?\/\//.test(item.src) && (item.type?.startsWith("video/webm") || /\.webm(?:\?|$)/i.test(item.src)) &&
          item.width && item.height && Math.min(item.width, item.height) <= 720)
          .sort((a, b) => b.width! * b.height! - a.width! * a.height!)[0] : undefined;
        if (request.type === "video" && !video && !(image.width && image.height &&
          Math.min(image.width, image.height) <= 720 && /\.webm(?:\?|$)/i.test(image.url))) return [];
        return [
          {
            id: randomUUID(),
            title: page.title.replace(/^File:/, ""),
            creator,
            license,
            licenseUrl: metadata.LicenseUrl?.value ?? "",
            sourceUrl: image.descriptionurl,
            thumbnail: image.thumburl,
            url: video ? new URL(video.src, "https://commons.wikimedia.org").href : image.url,
            type: request.type,
            provider: "wikimedia",
            width: video?.width ?? image.width,
            height: video?.height ?? image.height,
          },
        ];
      });
    } else {
      const config = this.config();
      const key = config.key(request.provider);
      if (!key)
        throw new Error("请先在素材源设置中配置 " + request.provider + " 密钥");
      const cacheKey = JSON.stringify(request);
      const cached = config.cached(cacheKey);
      results = cached ?? (await searchKeyedStock(request, key, (input, init) => fetch(input, { ...init, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : init?.signal })));
      if (!cached)
        config.cache(
          cacheKey,
          results,
          request.provider === "coverr" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000,
        );
    }
    if (this.results.size > 500) this.results.clear();
    for (const item of results) this.results.set(item.id, item);
    this.config().remember(results);
    return results;
  }

  async fillTimeline(raw: unknown) {
    const { timeline, provider, preferredType, useLocal } = z
      .object({
        timeline: TimelineSpecSchema,
        provider: z.enum(STOCK_SOURCE_IDS).default("all"),
        preferredType: z.enum(["auto", "image", "video"]).default("auto"),
        useLocal: z.boolean().default(true),
      })
      .parse(raw);
    const supported: readonly string[] = provider === "all" ? ["video", "image"] :
      STOCK_PROVIDERS.find((item) => item.id === provider)!.types;
    const types = (preferredType === "image" ? ["image"] : ["video", "image"])
      .filter(type => supported.includes(type)) as ("image" | "video")[];
    if (!types.length) throw new Error("自动配画面需要图片或视频素材源");
    const assignments: { shotId: string; file?: string; note: string }[] = [];
    const [library, projectFiles] = useLocal ? await Promise.all([
      searchLocalLibrary({ lane: timeline.scenario }), projectLibraryFiles(timeline.scenario, timeline.projectId),
    ]) : [{ files: [] }, []];
    const local = { files: [...new Map([...projectFiles, ...library.files].map(item => [item.file, item])).values()] };
    const used = new Set<string>(timeline.shots.flatMap(shot => shot.visualAssetPath ? [shot.visualAssetPath] : []));
    let creator = "";
    let previousProvider = "";
    for (const shot of timeline.shots) {
      if (timeline.scenario === "commerce" && shot.preserveOriginalPixels) {
        assignments.push({ shotId: shot.shotId, note: "保留商品原图" });
        continue;
      }
      if (shot.visualAssetPath) {
        assignments.push({ shotId: shot.shotId, note: "保留已有素材" });
        continue;
      }
      const candidates = local.files.filter((item) => types.includes(item.type as "image" | "video") && !used.has(item.file));
      const score = (name: string) => {
        const tokens =
          (shot.headline + " " + timeline.title)
            .toLowerCase()
            .match(/[a-z0-9]+|[\u4e00-\u9fff]{2}/g) ?? [];
        return tokens.filter((token) => name.toLowerCase().includes(token))
          .length;
      };
      candidates.sort((a, b) => types.indexOf(a.type as "image" | "video") - types.indexOf(b.type as "image" | "video") || score(b.name) - score(a.name));
      if (candidates.length) {
        const selected = candidates[0];
        used.add(selected.file);
        assignments.push({
          shotId: shot.shotId,
          file: selected.file,
          note: "本地素材 · " + selected.name,
        });
        continue;
      }
      try {
        const query =
          shot.stockQuery?.trim() || shot.headline.trim() || timeline.title;
        let downloaded: Awaited<ReturnType<StockMediaService["download"]>> | undefined;
        for (const type of types) {
          let results: StockItem[] = [];
          if (creator) results = await this.search({ query, provider, type, creator }).catch(() => []);
          if (!results.length) results = await this.search({ query, provider, type }).catch(() => []);
          results = results.filter(item => !used.has(item.url)).sort((a, b) =>
            Number(b.provider === previousProvider && b.creator === creator) - Number(a.provider === previousProvider && a.creator === creator) ||
            Number(b.creator === creator) - Number(a.creator === creator) ||
            Number(b.provider === previousProvider) - Number(a.provider === previousProvider));
          for (const selected of results) {
            try {
              downloaded = await this.download({ id: selected.id });
              used.add(selected.url);
              break;
            } catch { /* A broken stock file must not prevent another rendition or image fallback. */ }
          }
          if (downloaded) break;
        }
        if (!downloaded) {
          assignments.push({
            shotId: shot.shotId,
            note: "未找到匹配素材，使用标题卡与现有布景",
          });
          continue;
        }
        creator = downloaded.creator;
        previousProvider = downloaded.provider;
        assignments.push({
          shotId: shot.shotId,
          file: downloaded.file,
          note: downloaded.creator + " · " + downloaded.license,
        });
      } catch (error) {
        assignments.push({
          shotId: shot.shotId,
          note:
            "素材未取得，使用现有布景：" +
            (error instanceof Error ? error.message : String(error)),
        });
      }
    }
    return { assignments };
  }

  async download(raw: unknown, signal?: AbortSignal) {
    const { id } = z.object({ id: z.string().uuid() }).parse(raw);
    const item = this.results.get(id) ?? this.config().result(id);
    if (!item) throw new Error("素材搜索结果已过期，请重新搜索");
    const response = await fetch(item.url, {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60000)]) : AbortSignal.timeout(60000),
      headers: { "User-Agent": "AIVideoStudio/0.2 (local video authoring)" },
    });
    if (!response.ok || !response.body) throw new Error("素材下载失败");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 40 * 1024 * 1024)
        throw new Error("素材超过 40 MB，请选择较小文件");
      chunks.push(chunk);
    }
    const root = path.resolve(studioStateRoot(), "stock");
    await mkdir(root, { recursive: true });
    const directory = await mkdtemp(path.join(root, "asset-"));
    const rawFile = path.join(directory, "download.bin");
    await writeFile(rawFile, Buffer.concat(chunks));
    const extension = { image: ".png", video: ".mp4", audio: ".wav" }[
      item.type
    ];
    const file = path.join(directory, "media" + extension);
    const options =
      item.type === "image"
        ? ["-frames:v", "1"]
        : item.type === "audio"
          ? ["-vn", "-ar", "48000", "-c:a", "pcm_s16le"]
          : [
              ...softwareH264Options(undefined,"veryfast"),
              "-pix_fmt",
              "yuv420p",
              "-c:a",
              "aac",
              "-movflags",
              "+faststart",
            ];
    try {
      await run(process.env.FFMPEG_BIN ?? "ffmpeg",
        ["-v", "error", "-nostdin", "-i", rawFile, ...options, file],
        { windowsHide: true, timeout: 180000, signal },
      );
      await writeFile(
        path.join(directory, "attribution.json"),
        JSON.stringify({ ...item, file }, null, 2),
      );
    } finally {
      await unlink(rawFile).catch(() => {});
    }
    return { ...item, file };
  }
}
