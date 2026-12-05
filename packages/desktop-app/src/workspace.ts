import {studioFetch as fetch} from "./runtime-endpoints";
import {SIDECAR_BASE} from "./runtime-endpoints";
import type { ShotSpec } from "@platform/contracts";

export type Lane = "commerce" | "topic";
export type ShotEdit = Partial<
  Pick<
    ShotSpec,
    | "description"
    | "stockQuery"
    | "badgeText"
    | "headline"
    | "narration"
    | "durationSec"
    | "motionPreset"
    | "visualAssetPath"
    | "camera"
    | "voice"
    | "speaker"
  >
>;
export type Stems = import("@platform/contracts").ProjectSnapshot["stems"];
export type Picture = { url: string; name: string };
export type Delivery = {
  mp4Path: string;
  zipArchivePath: string;
  title: string;
};
export type SavedProject = import("@platform/contracts").ProjectSnapshot;

function openStorage() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("studio-edit-projects", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("projects");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function legacyProjectLibrary(
  lane: Lane,
): Promise<{ key: string; name: string }[]> {
  const db = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const matches: { key: string; name: string }[] = [];
      const request = db
        .transaction("projects")
        .objectStore("projects")
        .openCursor(IDBKeyRange.bound(lane + "/", lane + "/\uffff"));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(matches);
          return;
        }
        const item = cursor.value as SavedProject;
        if (!String(cursor.key).startsWith(lane + "/library/"))
          matches.push({
            key: String(cursor.key),
            name: item.sku?.productName ?? item.topic?.topicTitle ?? "未命名",
          });
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
async function legacyProjectStorage(
  lane: Lane,
  project?: SavedProject,
  key: string = lane,
): Promise<SavedProject | undefined> {
  const db = await openStorage();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("projects", project ? "readwrite" : "readonly");
      const store = tx.objectStore("projects");
      const request = project ? store.put(project, lane) : store.get(key);
      if (project)
        store.put(
          project,
          lane + "/" + (project.sku?.skuId ?? project.topic?.projectId),
        );
      tx.oncomplete = () =>
        resolve(
          project ? undefined : (request.result as SavedProject | undefined),
        );
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function exportPicture(picture?: Picture) {
  if (!picture || picture.url.startsWith("data:")) return picture?.url;
  const response = await fetch(picture.url);
  if (!response.ok) throw new Error("读取项目图片失败");
  return dataUrl(await response.blob());
}

export function timecode(sec: number) {
  const tenths = Math.floor(sec * 10 + 0.00001);
  return (
    [Math.floor(tenths / 600), Math.floor(tenths / 10) % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":") +
    "." +
    (tenths % 10)
  );
}

async function legacyLibraryRecords<T>(
  lane: Lane,
  kind: string,
): Promise<{ id: string; name: string; value: T }[]> {
  const db = await openStorage();
  const prefix = lane + "/library/" + kind + "/";
  try {
    return await new Promise((resolve, reject) => {
      const result: { id: string; name: string; value: T }[] = [];
      const request = db
        .transaction("projects")
        .objectStore("projects")
        .openCursor(IDBKeyRange.bound(prefix, prefix + "\uffff"));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(result);
          return;
        }
        result.push(cursor.value);
        cursor.continue();
      };
    });
  } finally {
    db.close();
  }
}
async function legacySaveLibraryRecord<T>(
  lane: Lane,
  kind: string,
  record: { id: string; name: string; value: T },
  remove = false,
) {
  const db = await openStorage();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("projects", "readwrite");
      const store = tx.objectStore("projects");
      const key = lane + "/library/" + kind + "/" + record.id;
      if (remove) store.delete(key);
      else store.put(record, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

interface StorageRow {
  lane: Lane;
  key: string;
  value: unknown;
  version: number;
  deleted?: boolean;
}
const versions = new Map<string, number>();
class StorageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
function versionKey(lane: Lane, key: string) {
  return lane + "\n" + key;
}
function remember(rows: StorageRow[]) {
  for (const row of rows)
    if(row.value!==null&&row.value!==undefined)versions.set(versionKey(row.lane, row.key), row.version);
}
async function storageRequest(
  route: string,
  options: RequestInit = {},
): Promise<unknown> {
  let error: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(
        SIDECAR_BASE + "/v1/storage/" + route,
        {
          ...options,
          signal: AbortSignal.timeout(10000),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new StorageError(
          body.error ?? "本机工程存储请求失败",
          response.status,
        );
      return body;
    } catch (cause) {
      if (cause instanceof StorageError) throw cause;
      error = cause;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw error;
}
async function normalizePictures<T>(value: T): Promise<T> {
  if (typeof value !== "object" || !value) return value;
  const next = { ...value } as Record<string, unknown>;
  for (const field of ["foreground", "background", "picture"]) {
    const picture = next[field] as Picture | undefined;
    if (picture?.url)
      next[field] = { ...picture, url: await exportPicture(picture) };
  }
  return next as T;
}
async function writeRemote(
  records: {
    lane: Lane;
    key: string;
    value: unknown;
    expectedVersion?: number;
  }[],
) {
  const rows = (await storageRequest("records", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestId: crypto.randomUUID(), records }),
  })) as StorageRow[];
  remember(rows);
  return rows;
}
async function readRemote(lane: Lane, key: string) {
  const row = (await storageRequest(
    "record?" + new URLSearchParams({ lane, key }),
  )) as StorageRow;
  remember([row]);
  return row;
}
export async function projectStorage(
  lane: Lane,
  project?: SavedProject,
  key: string = lane,
): Promise<SavedProject | undefined> {
  if (project) {
    const normalized = await normalizePictures(project);
    const identity = normalized.sku?.skuId ?? normalized.topic?.projectId;
    if (!identity) throw new Error("工程缺少项目标识");
    const projectKey = lane + "/" + encodeURIComponent(identity);
    const rows = (await storageRequest("project", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        lane,
        value: normalized,
        expectedProjectVersion: versions.get(versionKey(lane, projectKey))??0,
      }),
    })) as StorageRow[];
    remember(rows);
    await legacyProjectStorage(lane, normalized).catch(() => {});
    return;
  }
  try {
    const row = await readRemote(lane, key);
    if (row.deleted) {
      await removeCachedKey(key).catch(() => {});
      return;
    }
    if(key===lane){
      const value=row.value as SavedProject,identity=value.sku?.skuId??value.topic?.projectId;
      if(identity){
        const canonicalKey=lane+"/"+encodeURIComponent(identity);
        try{
          const canonical=await readRemote(lane,canonicalKey);
          if(canonical.deleted)return;
          return canonical.value as SavedProject;
        }catch(error){
          if(!(error instanceof StorageError)||error.status!==404)throw error;
          versions.set(versionKey(lane,canonicalKey),0);
        }
      }
    }
    return row.value as SavedProject;
  } catch (error) {
    if (error instanceof StorageError && error.status !== 404) throw error;
    let cachedKey = key;
    if (key.startsWith(lane + "/")) {
      try {
        cachedKey = lane + "/" + decodeURIComponent(key.slice(lane.length + 1));
      } catch {
        /* Legacy keys may contain a literal percent sign. */
      }
    }
    const cached = await legacyProjectStorage(lane, undefined, cachedKey).catch(
      () => undefined,
    );
    if (!cached) return;
    if (error instanceof StorageError && error.status === 404) {
      const normalized = await normalizePictures(cached);
      try {
        await writeRemote([
          { lane, key, value: normalized, expectedVersion: 0 },
        ]);
      } catch {
        return (await readRemote(lane, key)).value as SavedProject;
      }
      return normalized;
    }
    return cached;
  }
}
export async function projectLibrary(
  lane: Lane,
): Promise<{ key: string; name: string }[]> {
  const cached = await legacyProjectLibrary(lane).catch(() => []);
  try {
    const rows = (await storageRequest(
      "projects?" + new URLSearchParams({ lane }),
    )) as StorageRow[];
    remember(rows);
    const entries = new Map(
      cached.map((item) => {
        const key =
          lane + "/" + encodeURIComponent(item.key.slice(lane.length + 1));
        return [key, { ...item, key }];
      }),
    );
    for (const row of rows) {
      if (row.deleted) {
        entries.delete(row.key);
        continue;
      }
      if (row.key.startsWith(lane + "/library/")) continue;
      const project = row.value as SavedProject;
      entries.set(row.key, {
        key: row.key,
        name:
          (row as StorageRow & { name?: string }).name ??
          project?.sku?.productName ??
          project?.topic?.topicTitle ??
          "未命名",
      });
    }
    return [...entries.values()];
  } catch (error) {
    if (error instanceof StorageError) throw error;
    return cached;
  }
}
export async function libraryRecords<T>(
  lane: Lane,
  kind: string,
): Promise<{ id: string; name: string; value: T }[]> {
  const cached = await legacyLibraryRecords<T>(lane, kind).catch(() => []);
  const prefix = lane + "/library/" + kind + "/";
  try {
    let rows = (await storageRequest(
      "list?" + new URLSearchParams({ lane, prefix }),
    )) as StorageRow[];
    remember(rows);
    const existing = new Set(rows.map((row) => row.key));
    for (const item of cached) {
      if (existing.has(prefix + item.id)) continue;
      const normalized = {
        ...item,
        value: await normalizePictures(item.value),
      };
      try {
        await writeRemote([
          {
            lane,
            key: prefix + item.id,
            value: normalized,
            expectedVersion: 0,
          },
        ]);
      } catch (error) {
        if (!(error instanceof StorageError)) throw error;
      }
    }
    if (cached.some((item) => !existing.has(prefix + item.id))) {
      rows = (await storageRequest(
        "list?" + new URLSearchParams({ lane, prefix }),
      )) as StorageRow[];
      remember(rows);
    }
    return rows
      .filter((row) => !row.deleted)
      .map((row) => row.value as { id: string; name: string; value: T });
  } catch (error) {
    if (error instanceof StorageError) throw error;
    return cached;
  }
}
export async function saveLibraryRecord<T>(
  lane: Lane,
  kind: string,
  record: { id: string; name: string; value: T },
  remove = false,
) {
  const key = lane + "/library/" + kind + "/" + record.id;
  if (remove) {
    await storageRequest("record?" + new URLSearchParams({ lane, key }), {
      method: "DELETE",
    });
    await legacySaveLibraryRecord(lane, kind, record, true).catch(() => {});
    versions.delete(versionKey(lane, key));
    return;
  }
  const normalized = {
    ...record,
    value: await normalizePictures(record.value),
  };
  await writeRemote([
    {
      lane,
      key,
      value: normalized,
      expectedVersion: versions.get(versionKey(lane, key)),
    },
  ]);
  await legacySaveLibraryRecord(lane, kind, normalized).catch(() => {});
}

async function removeCachedKey(key: string) {
  const db = await openStorage();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("projects", "readwrite");
      tx.objectStore("projects").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function deleteProject(lane: Lane, projectId: string) {
  const key = lane + "/" + encodeURIComponent(projectId);
  await storageRequest("record?" + new URLSearchParams({ lane, key }), {
    method: "DELETE",
  });
  await removeCachedKey(key).catch(() => {});
  if (key !== lane + "/" + projectId)
    await removeCachedKey(lane + "/" + projectId).catch(() => {});
  const latest = await legacyProjectStorage(lane).catch(() => undefined);
  if ((latest?.sku?.skuId ?? latest?.topic?.projectId) === projectId)
    await removeCachedKey(lane).catch(() => {});
  versions.delete(versionKey(lane, key));
  versions.delete(versionKey(lane, lane));
}
