import {validateSvg} from "../../core-renderer/src/vector-image.js";
import { mkdir, writeFile, rename, unlink, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID,createHash } from "node:crypto";
import type { CreditBillingLedger } from "./ledger-service.js";
import type { GatewayRuntimeConfig } from "./config.js";

export async function downloadJobResult(
  ledger: CreditBillingLedger,
  config: GatewayRuntimeConfig,
  jobId: string,
  index: number,
) {
  const job = ledger.findJob(jobId);
  if (!job || job.status !== "SUCCESS") throw new Error("任务尚未成功完成");
  const url = job.resultUrls[index];
  if (!Number.isInteger(index) || index < 0 || !url)
    throw new Error("生成结果不存在");
  const directory=path.join(config.stateDir,"generated-assets");await mkdir(directory,{recursive:true});
  const cacheName=createHash("sha256").update(jobId+":"+index).digest("hex"),cacheFile=path.join(directory,cacheName+".json");
  try{const cached=JSON.parse(await readFile(cacheFile,"utf8")),file=path.join(directory,cached.name);if(path.dirname(file)===directory&&/^[\w-]+\.(png|jpg|webp|gif|svg|wav|mp4|mp3)$/.test(cached.name)&&(await stat(file)).size===cached.bytes&&createHash("sha256").update(await readFile(file)).digest("hex")===cached.sha256)return {file,kind:cached.kind,bytes:cached.bytes};}catch{}
  const address = new URL(url);
  if (!["https:", "http:"].includes(address.protocol))
    throw new Error("生成结果地址无效");
  const response = await fetch(address, {
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok || !response.body)
    throw new Error("结果下载失败，请稍后重试");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 512 * 1024 * 1024)
      throw new Error("生成结果超过本机单文件下载限制");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  let extension: string;
  let kind: "image" | "audio" | "video";
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    extension = ".png";
    kind = "image";
  } else if (bytes[0] === 255 && bytes[1] === 216) {
    extension = ".jpg";
    kind = "image";
  } else if (bytes.subarray(8, 12).toString() === "WEBP") {
    extension = ".webp";
    kind = "image";
  } else if (/^GIF8[79]a$/.test(bytes.subarray(0,6).toString("ascii"))) {
    extension=".gif";kind="image";
  } else if (/^(?:\ufeff)?\s*(?:<\?xml\b|<svg\b)/i.test(bytes.subarray(0,4096).toString("utf8"))) {
    validateSvg(bytes);extension=".svg";kind="image";
  } else if (bytes.subarray(8, 12).toString() === "WAVE") {
    extension = ".wav";
    kind = "audio";
  } else if (bytes.subarray(4, 8).toString() === "ftyp") {
    extension = ".mp4";
    kind = "video";
  } else if (
    bytes.subarray(0, 3).toString() === "ID3" ||
    response.headers.get("content-type")?.includes("audio/mpeg")
  ) {
    extension = ".mp3";
    kind = "audio";
  } else throw new Error("结果格式暂不支持应用，请从生成结果地址保存原文件");
  const file = path.join(
    directory,
    jobId.replace(/[^\w-]/g, "_") + "-" + index + extension,
  );
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
  await writeFile(cacheFile,JSON.stringify({name:path.basename(file),kind,bytes:size,sha256:createHash("sha256").update(bytes).digest("hex")}));
  return { file, kind, bytes: size };
}
