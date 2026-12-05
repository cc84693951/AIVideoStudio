import { z } from "zod";
function text(value: string) {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(
      /&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[0-9a-f]+|[0-9]+);/gi,
      (entity) => {
        const names: Record<string, string> = {
          "&amp;": "&",
          "&quot;": '"',
          "&apos;": "'",
          "&lt;": "<",
          "&gt;": ">",
          "&nbsp;": " ",
        };
        if (names[entity.toLowerCase()]) return names[entity.toLowerCase()];
        const code = entity.slice(2, -1);
        const point = code.toLowerCase().startsWith("x")
          ? parseInt(code.slice(1), 16)
          : parseInt(code, 10);
        return Number.isFinite(point) && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : entity;
      },
    )
    .replace(/\s+/g, " ")
    .trim();
}
function meta(html: string, name: string) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = Object.fromEntries(
      Array.from(tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*(["'])(.*?)\2/g), (m) => [
        m[1].toLowerCase(),
        m[3],
      ]),
    );
    if (
      attrs.property?.toLowerCase() === name ||
      attrs.name?.toLowerCase() === name
    )
      return text(attrs.content ?? "");
  }
  return "";
}
export function parseProductPage(html: string, source: string) {
  const nodes: any[] = [];
  function visit(value: any) {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    nodes.push(value);
    if (value["@graph"]) visit(value["@graph"]);
    if (value.mainEntity) visit(value.mainEntity);
  }
  for (const match of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      visit(JSON.parse(match[1]));
    } catch {}
  }
  const product =
    nodes.find((value) =>
      [value["@type"]]
        .flat()
        .some((type) => String(type).toLowerCase() === "product"),
    ) ?? {};
  const productName =
    text(product.name ?? meta(html, "og:title") ?? "") ||
    text(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  if (
    !productName ||
    /^(?:用户登录|登录|sign in|access denied|just a moment)/i.test(productName)
  )
    throw new Error("页面未提供可读取的商品信息，请上传商品图并填写资料");
  const description = text(
    product.description ??
      meta(html, "og:description") ??
      meta(html, "description") ??
      "",
  );
  const offers = Array.isArray(product.offers)
    ? product.offers[0]
    : product.offers;
  const price = String(
    offers?.price ??
      offers?.lowPrice ??
      meta(html, "product:price:amount") ??
      "",
  );
  const currency = String(
    offers?.priceCurrency ?? meta(html, "product:price:currency") ?? "",
  );
  const sourceImages = [product.image ?? [], meta(html, "og:image")]
    .flat(2)
    .filter(Boolean)
    .map((value: any) => (typeof value === "string" ? value : value.url))
    .filter(Boolean);
  const images = [
    ...new Set<string>(
      sourceImages.flatMap((image: string) => {
        try {
          const url = new URL(image, source);
          return ["http:", "https:"].includes(url.protocol) ? [url.href] : [];
        } catch {
          return [];
        }
      }),
    ),
  ].slice(0, 5);
  return {
    productName,
    productDescription: description,
    brandName:
      typeof product.brand === "string" ? product.brand : product.brand?.name,
    price,
    currency,
    priceText: price ? (currency ? currency + " " : "") + price : "",
    productImages: images,
    verifiedNumbers: [
      ...new Set(
        (productName + " " + description + " " + price).match(
          /[0-9]+(?:[.][0-9]+)?/g,
        ) ?? [],
      ),
    ],
    sourceUrl: source,
  };
}
export async function ingestProduct(raw: unknown) {
  const { url } = z.object({ url: z.string().url().max(3000) }).parse(raw),
    source = new URL(url);
  if (!["http:", "https:"].includes(source.protocol))
    throw new Error("商品链接需要使用HTTP或HTTPS");
  const response = await fetch(source, {
    signal: AbortSignal.timeout(30000),
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; StudioProductImport/0.3)",
      Accept: "text/html",
    },
  });
  if (!response.ok || !response.body)
    throw new Error("商品页面读取失败：" + response.status);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) throw new Error("商品页面过大，请手动填写资料");
    chunks.push(chunk);
  }
  return parseProductPage(
    Buffer.concat(chunks).toString("utf8"),
    response.url || url,
  );
}
