import type { StockItem } from "./stock-media.js";
import type { StockProviderId } from "@platform/contracts";
import { randomUUID } from "node:crypto";
type Kind = StockItem["type"];
type Request = {
  query: string;
  type: Kind;
  provider: StockProviderId;
  creator?: string;
};
export async function searchKeyedStock(
  request: Request,
  key: string,
  requestFetch: typeof fetch = fetch,
): Promise<StockItem[]> {
  const { provider, type, query } = request;
  let endpoint: string,
    params: Record<string, string>,
    headers: Record<string, string> = {};
  if (provider === "pixabay") {
    if (type === "audio") throw new Error("Pixabay 此入口支持图片和视频");
    endpoint = "https://pixabay.com/api/" + (type === "video" ? "videos/" : "");
    params = {
      key,
      q: query.slice(0, 100),
      safesearch: "true",
      per_page: "12",
    };
  } else if (provider === "pexels") {
    if (type === "audio") throw new Error("Pexels 不提供音频搜索");
    endpoint =
      "https://api.pexels.com/v1/" +
      (type === "video" ? "videos/search" : "search");
    params = { query, per_page: "12" };
    headers.Authorization = key;
  } else if (provider === "coverr") {
    if (type !== "video") throw new Error("Coverr 此入口仅提供视频");
    endpoint = "https://api.coverr.co/videos";
    params = {
      query,
      page_size: "12",
      urls: "true",
      filter: "is_premium:false",
    };
    headers["x-api-key"] = key;
  } else if (provider === "jamendo") {
    if (type !== "audio") throw new Error("Jamendo 仅提供音乐");
    endpoint = "https://api.jamendo.com/v3.0/tracks/";
    params = {
      client_id: key,
      format: "json",
      search: query,
      limit: "30",
      include: "licenses",
      ccnc: "false",
      audioformat: "mp32",
    };
  } else if (provider === "freesound") {
    if (type !== "audio") throw new Error("Freesound 仅提供音频");
    endpoint = "https://freesound.org/apiv2/search/";
    params = {
      query,
      page_size: "30",
      fields: "id,name,username,license,url,previews",
      filter: 'license:"Attribution" OR license:"Creative Commons 0"',
    };
    headers.Authorization = "Token " + key;
  } else throw new Error("不支持的素材源");
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params).toString();
  const response = await requestFetch(url, {
    headers,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new Error(
      provider +
        " 素材服务返回 " +
        response.status +
        "，请检查密钥、额度或稍后重试",
    );
  const data = (await response.json()) as Record<string, unknown>;
  const rows = (value: unknown): Record<string, any>[] =>
    Array.isArray(value) ? value : [];
  const make = (
    item: Omit<StockItem, "id" | "provider" | "type">,
  ): StockItem => ({ id: randomUUID(), provider, type, ...item });
  let results: StockItem[] = [];
  if (provider === "pixabay")
    results = rows(data.hits).flatMap((item) => {
      const rendition =
        type === "video"
          ? item.videos?.medium || item.videos?.small
          : undefined;
      const url = type === "video" ? rendition?.url : item.largeImageURL;
      return url
        ? [
            make({
              title: item.tags || query,
              creator: item.user || "",
              license: "Pixabay Content License",
              licenseUrl: "https://pixabay.com/service/license-summary/",
              sourceUrl: item.pageURL,
              thumbnail:
                type === "video" ? rendition.thumbnail : item.webformatURL,
              url,
              width: rendition?.width ?? item.imageWidth,
              height: rendition?.height ?? item.imageHeight,
            }),
          ]
        : [];
    });
  if (provider === "pexels")
    results = rows(type === "video" ? data.videos : data.photos).flatMap(
      (item) => {
        const files = rows(item.video_files).filter(
          (file) =>
            file.file_type === "video/mp4" &&
            file.link &&
            file.width &&
            file.height,
        );
        files.sort(
          (a, b) =>
            Math.abs(Math.max(a.width, a.height) - 1920) -
            Math.abs(Math.max(b.width, b.height) - 1920),
        );
        const url =
          type === "video"
            ? files[0]?.link
            : item.src?.large2x || item.src?.large;
        return url
          ? [
              make({
                title: item.alt || query,
                creator: item.photographer || item.user?.name || "",
                license: "Pexels License",
                licenseUrl: "https://www.pexels.com/license/",
                sourceUrl: item.url,
                thumbnail: type === "video" ? item.image : item.src?.medium,
                url,
                width: type === "video" ? files[0]?.width : item.width,
                height: type === "video" ? files[0]?.height : item.height,
              }),
            ]
          : [];
      },
    );
  if (provider === "coverr")
    results = rows(data.hits)
      .filter((item) => item.is_premium !== true && item.urls?.mp4)
      .map((item) =>
        make({
          title: item.title || query,
          creator: item.author?.name || "Coverr",
          license: "Coverr License",
          licenseUrl: "https://coverr.co/license",
          sourceUrl: "https://coverr.co/videos/" + encodeURIComponent(item.id),
          thumbnail: item.poster || item.thumbnail,
          url: item.urls.mp4,
        }),
      );
  if (provider === "jamendo") {
    const status = data.headers as
      { status?: string; error_message?: string } | undefined;
    if (status?.status === "failed")
      throw new Error("Jamendo 查询失败，请检查 Client ID");
    results = rows(data.results)
      .filter(
        (item) =>
          item.audiodownload_allowed === true &&
          item.audiodownload &&
          /^https?:\/\/creativecommons\.org\/licenses\/by\/[0-9.]+\/?$/i.test(
            item.license_ccurl,
          ),
      )
      .map((item) =>
        make({
          title: item.name || query,
          creator: item.artist_name || "",
          license: "CC-BY",
          licenseUrl: item.license_ccurl,
          sourceUrl: item.shareurl || item.shorturl,
          thumbnail: item.image,
          url: item.audiodownload,
        }),
      );
  }
  if (provider === "freesound")
    results = rows(data.results)
      .filter(
        (item) =>
          /^https?:\/\/creativecommons\.org\/(?:licenses\/by\/[0-9.]+|publicdomain\/zero\/[0-9.]+)\/?$/i.test(
            item.license,
          ) && item.previews?.["preview-hq-mp3"],
      )
      .map((item) =>
        make({
          title: item.name || query,
          creator: item.username || "",
          license: item.license.includes("/by/") ? "CC-BY" : "CC0",
          licenseUrl: item.license,
          sourceUrl: item.url,
          url: item.previews["preview-hq-mp3"],
        }),
      );
  return results
    .filter((item) => !request.creator || request.creator === item.creator)
    .slice(0, 12);
}
