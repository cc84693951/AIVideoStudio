import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { StudioRecordStore } from "./project-store.js";
import { studioStateRoot } from "./studio-paths.js";
const schema = z.object({
  lane: z.enum(["commerce", "topic"]),
  directory: z.string().optional(),
  query: z.string().max(160).default(""),
  type: z.enum(["all", "image", "video", "audio"]).default("all"),
  recursive: z.boolean().default(true),
});
export interface LocalLibraryFile {
  id: string;
  file: string;
  name: string;
  type: "image" | "video" | "audio";
  directory: string;
  modified: string;
}
export async function projectLibraryFiles(lane: "commerce" | "topic", projectId: string): Promise<LocalLibraryFile[]> {
  const records = new StudioRecordStore(), files: LocalLibraryFile[] = [];
  try {
    const prefixes = [lane + "/library/project-" + encodeURIComponent(projectId) + "/materials/",
      lane + "/library/media-project-" + encodeURIComponent(projectId) + "/sources/"];
    const importRoot = path.resolve(studioStateRoot(), "imports", lane);
    for (const prefix of prefixes) for (const row of records.list({ lane, prefix })) {
      if (row.deleted) continue;
      const value = row.value?.value;
      if (!value || value.projectId !== projectId || typeof value.filePath !== "string" || !["image", "video"].includes(value.kind)) continue;
      const file = path.resolve(value.filePath), relative = path.relative(importRoot, file);
      if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) continue;
      try {
        const info = await stat(file); if (!info.isFile()) continue;
        files.push({ id: value.id, file, name: value.name ?? value.originalName ?? path.basename(file),
          type: value.kind, directory: path.dirname(file), modified: info.mtime.toISOString() });
      } catch { /* Removed files are not offered as stock candidates. */ }
    }
    return files;
  } finally { records.close(); }
}
const types: Record<string, LocalLibraryFile["type"]> = {
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".webp": "image",
  ".mp4": "video",
  ".mov": "video",
  ".webm": "video",
  ".mkv": "video",
  ".wav": "audio",
  ".mp3": "audio",
  ".m4a": "audio",
  ".ogg": "audio",
  ".flac": "audio",
};
export function localLibraryRoots(lane: unknown) {
  const value = z.enum(["commerce", "topic"]).parse(lane),
    store = new StudioRecordStore();
  try {
    return store
      .list({ lane: value, prefix: value + "/library/media-directories/" })
      .filter((row) => !row.deleted)
      .map(
        (row) =>
          row.value as {
            id: string;
            name: string;
            value: { directory: string };
          },
      );
  } finally {
    store.close();
  }
}
export function removeLocalLibraryRoot(raw: unknown) {
  const { lane, id } = z
    .object({
      lane: z.enum(["commerce", "topic"]),
      id: z.string().regex(/^[a-f0-9]{32}$/),
    })
    .parse(raw);
  const store = new StudioRecordStore();
  try {
    return store.remove({
      lane,
      key: lane + "/library/media-directories/" + id,
    });
  } finally {
    store.close();
  }
}
export async function searchLocalLibrary(raw: unknown) {
  const request = schema.parse(raw),
    notes: string[] = [];
  let roots = localLibraryRoots(request.lane).map((row) => row.value.directory);
  if (request.directory) {
    if (
      !path.isAbsolute(request.directory) ||
      /^[a-z]+:\/\//i.test(request.directory)
    )
      throw new Error("请输入完整的本地文件夹路径");
    const directory = await realpath(request.directory);
    if (!(await stat(directory)).isDirectory())
      throw new Error("请选择素材文件夹");
    roots = [directory];
    const id = createHash("sha256")
      .update(
        process.platform === "win32" ? directory.toLowerCase() : directory,
      )
      .digest("hex")
      .slice(0, 32);
    const store = new StudioRecordStore();
    try {
      store.write({
        records: [
          {
            lane: request.lane,
            key: request.lane + "/library/media-directories/" + id,
            value: {
              id,
              name: path.basename(directory) || directory,
              value: { directory },
            },
          },
        ],
      });
    } finally {
      store.close();
    }
  }
  const files: LocalLibraryFile[] = [],
    seen = new Set<string>();
  let scanned = 0,
    truncated = false;
  const terms = request.query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  async function scan(directory: string, root: string, depth: number) {
    if (depth > 12 || files.length >= 1000 || scanned >= 20000) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      notes.push("无法读取：" + directory);
      return;
    }
    for (const entry of entries) {
      if (files.length >= 1000 || scanned >= 20000) {
        truncated = true;
        break;
      }
      scanned++;
      if (entry.isSymbolicLink()) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (
          request.recursive &&
          !["node_modules", ".git", ".codex", ".agents"].includes(entry.name)
        )
          await scan(file, root, depth + 1);
        continue;
      }
      const type = types[path.extname(entry.name).toLowerCase()];
      if (
        !type ||
        (request.type !== "all" && type !== request.type) ||
        !terms.every((term) => entry.name.toLocaleLowerCase().includes(term))
      )
        continue;
      const key = process.platform === "win32" ? file.toLowerCase() : file;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const metadata = await stat(file);
        files.push({
          id: createHash("sha256").update(key).digest("hex").slice(0, 32),
          file,
          name: entry.name,
          type,
          directory: root,
          modified: metadata.mtime.toISOString(),
        });
      } catch {
        notes.push("文件已不可用：" + file);
      }
    }
  }
  for (const root of roots) await scan(root, root, 0);
  return {
    files,
    roots: localLibraryRoots(request.lane),
    scanned,
    truncated,
    notes,
  };
}
