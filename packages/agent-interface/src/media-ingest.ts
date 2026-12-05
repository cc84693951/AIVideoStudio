import type { IncomingMessage } from "node:http";
import busboy from "busboy";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
  rename,
  unlink,
  rmdir,
  open,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { studioStateRoot } from "./studio-paths.js";
import { registerStudioAsset } from "./output-registry.js";
type Lane = "commerce" | "topic";
function identify(bytes: Buffer) {
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return { extension: "png", mime: "image/png", type: "image" };
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return { extension: "jpg", mime: "image/jpeg", type: "image" };
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return { extension: "webp", mime: "image/webp", type: "image" };
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WAVE"
  )
    return { extension: "wav", mime: "audio/wav", type: "audio" };
  if (bytes.toString("ascii", 4, 8) === "ftyp")
    return bytes.toString("ascii", 8, 12).startsWith("M4A")
      ? { extension: "m4a", mime: "audio/mp4", type: "audio" }
      : { extension: "mp4", mime: "video/mp4", type: "video" };
  if (bytes.toString("ascii", 0, 4) === "OggS")
    return { extension: "ogg", mime: "audio/ogg", type: "audio" };
  if (
    bytes.toString("ascii", 0, 3) === "ID3" ||
    (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0)
  )
    return { extension: "mp3", mime: "audio/mpeg", type: "audio" };
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])))
    return { extension: "webm", mime: "video/webm", type: "video" };
  throw new Error(
    "不支持的素材格式，请选择 PNG、JPEG、WebP、MP4、WebM 或常见音频",
  );
}
export async function uploadMedia(
  req: IncomingMessage,
  readJson: () => Promise<unknown>,
  options: {
    imagesOnly?: boolean;
    characterReferences?: boolean;
    projectId?:string;
    validateFile?:(file:string)=>Promise<void>;
    resolveLane: (fields: Record<string, string>) => Lane;
  },
) {
  const stagingRoot = path.join(studioStateRoot(), "upload-staging");
  await mkdir(stagingRoot, { recursive: true });
  const directory = await mkdtemp(path.join(stagingRoot, "upload-")),
    owned: string[] = [],
    fields: Record<string, string> = options.projectId?{projectId:options.projectId}:{};
  const inputs: { temporary: string; name: string }[] = [];
  try {
    if (req.headers["content-type"]?.startsWith("multipart/form-data")) {
      const pending: Promise<void>[] = [],
        parser = busboy({
          headers: req.headers,
          defParamCharset: "utf8",
          limits: {
            files: 5,
            fileSize: options.imagesOnly ? 8 * 1024 * 1024 : 100 * 1024 * 1024,
            fields: 16,
            fieldSize: 65536,
            parts: 22,
          },
        });
      let limitError = "";
      parser.on("field", (name, value) => {
        fields[name] = value;
      });
      parser.on("filesLimit", () => {
        limitError = "单次最多上传5个文件";
      });
      parser.on("partsLimit", () => {
        limitError = "上传字段过多";
      });
      parser.on("file", (_name, stream, info) => {
        const temporary = path.join(directory, randomUUID() + ".bin");
        owned.push(temporary);
        inputs.push({
          temporary,
          name: path.basename(info.filename) || "素材",
        });
        stream.on("limit", () => {
          limitError = "上传素材超过大小限制";
        });
        const task = pipeline(stream, createWriteStream(temporary)).then(
          () => {},
        );
        task.catch(() => {});
        pending.push(task);
      });
      let parseError: unknown;
      try {
        await new Promise<void>((resolve, reject) => {
          parser.on("close", resolve);
          parser.on("error", reject);
          req.on("error", reject);
          req.on("aborted", () => reject(new Error("上传连接已中断")));
          req.pipe(parser);
        });
      } catch (error) {
        parseError = error;
        req.resume();
      }
      const completed = await Promise.allSettled(pending);
      if (parseError) throw parseError;
      const failed = completed.find((item) => item.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
      if (limitError) throw new Error(limitError);
      if (options.imagesOnly && !options.characterReferences && !fields.productId)
        throw new Error("缺少商品ID");
      if (!options.imagesOnly && !fields.projectId)
        throw new Error("缺少项目ID");
    } else {
      const body = z
        .object({
          dataUrl: z.string().max(12 * 1024 * 1024),
          name: z.string().min(1).max(255),
          projectId: z.string().optional(),
        })
        .parse(await readJson());
      const data =
        /^data:(?:image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
          body.dataUrl,
        );
      if (!data) throw new Error("请上传PNG、JPEG或WebP图片");
      const bytes = Buffer.from(data[1], "base64");
      if (bytes.length > 8 * 1024 * 1024) throw new Error("单张图片最多8MB");
      const temporary = path.join(directory, randomUUID() + ".bin");
      owned.push(temporary);
      await writeFile(temporary, bytes);
      inputs.push({ temporary, name: body.name });
      if (body.projectId) fields.projectId = body.projectId;
    }
    if (!inputs.length) throw new Error("请至少上传一个文件");
    const lane = options.resolveLane(fields),
      target = path.join(studioStateRoot(), "uploads", lane);
    await mkdir(target, { recursive: true });
    const files = [];
    for (const input of inputs) {
      const handle = await open(input.temporary, "r");
      const head = Buffer.alloc(4096);
      let count;
      try {
        count = (await handle.read(head, 0, head.length, 0)).bytesRead;
      } finally {
        await handle.close();
      }
      const kind = identify(head.subarray(0, count));
      if (options.imagesOnly && kind.type !== "image")
        throw new Error("参考图仅支持PNG、JPEG和WebP");
      const id = randomUUID(),
        file = path.join(target, id + "." + kind.extension);
      await rename(input.temporary, file);
      owned.push(file);
      const size = (await stat(file)).size;
      files.push({
        id,
        name: input.name,
        file,
        filePath: file,
        url: "/api/files/" + encodeURIComponent(file),
        size,
        ...kind,
      });
    }
    for(const file of files)await options.validateFile?.(file.file);
    for (const file of files) {
      registerStudioAsset(file.file);
      await writeFile(
        file.file + ".json",
        JSON.stringify(
          {
            ...file,
            lane,
            projectId: fields.projectId,
            productId: fields.productId,
          },
          null,
          2,
        ),
      );
    }
    await rmdir(directory);
    return {
      files,
      paths: files.map((item) => item.url),
      ...(files.length === 1 ? files[0] : {}),
    };
  } catch (error) {
    await Promise.all(owned.map((file) => unlink(file).catch(() => {})));
    await rmdir(directory).catch(() => {});
    throw error;
  }
}
export async function uploadedPicture(file: string) {
  const bytes = await readFile(file),
    kind = identify(bytes.subarray(0, 4096));
  if (kind.type !== "image") throw new Error("请选择商品图片");
  return {
    name: path.basename(file),
    url: "data:" + kind.mime + ";base64," + bytes.toString("base64"),
  };
}

export async function persistPictureSource(source: string, lane: Lane) {
  let bytes: Buffer;
  if (source.startsWith("data:")) {
    const match = new RegExp(
      "^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$",
    ).exec(source);
    if (!match) throw new Error("图片格式无效");
    bytes = Buffer.from(match[2], "base64");
  } else {
    const url = new URL(source);
    if (!["https:", "http:"].includes(url.protocol))
      throw new Error("图片链接协议无效");
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok || !response.body)
      throw new Error("商品图片下载失败：" + response.status);
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > 8 * 1024 * 1024) throw new Error("商品图片超过8MB");
      chunks.push(chunk);
    }
    bytes = Buffer.concat(chunks);
  }
  if (bytes.length > 8 * 1024 * 1024) throw new Error("商品图片超过8MB");
  const kind = identify(bytes.subarray(0, 4096));
  if (kind.type !== "image") throw new Error("链接未返回商品图片");
  const directory = path.join(studioStateRoot(), "uploads", lane);
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, randomUUID() + "." + kind.extension);
  await writeFile(file, bytes);
  registerStudioAsset(file);
  await writeFile(
    file + ".json",
    JSON.stringify(
      { source, file, lane, createdAt: new Date().toISOString() },
      null,
      2,
    ),
  );
  return file;
}
