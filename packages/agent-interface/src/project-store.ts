import { studioStateRoot } from "./studio-paths.js";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { z } from "zod";
import {
  MetricEntrySchema,
  PresenterSchema,
  SkuFactContractSchema,
  ProjectSnapshotSchema,
} from "@platform/contracts";

const laneSchema = z.enum(["commerce", "topic"]);
const recordSchema = z.object({
  lane: laneSchema,
  key: z.string().min(1),
  value: z.unknown(),
  expectedVersion: z.number().int().nonnegative().optional(),
});
const locationSchema = recordSchema.pick({ lane: true, key: true });
interface Row {
  lane: string;
  key: string;
  value: string;
  version: number;
  updatedAt?:string;
}
export class StudioRecordStore {
  private readonly db: DatabaseSync;
  constructor(directory = studioStateRoot()) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(path.join(directory, "projects.sqlite"));
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS studio_assets(file TEXT PRIMARY KEY)",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS studio_outputs(file TEXT PRIMARY KEY)",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS studio_tombstones(lane TEXT NOT NULL,record_key TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(lane,record_key))",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS studio_writes(id TEXT PRIMARY KEY,digest TEXT NOT NULL,result TEXT NOT NULL)",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS studio_records(lane TEXT NOT NULL,record_key TEXT NOT NULL,value TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(lane,record_key))",
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const recordColumns=this.db.prepare("PRAGMA table_info(studio_records)").all() as {name:string}[];
      if(!recordColumns.some(column=>column.name==="updated_at"))this.db.exec("ALTER TABLE studio_records ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
      const columns = this.db
        .prepare("PRAGMA table_info(studio_tombstones)")
        .all() as { name: string }[];
      if (!columns.some((column) => column.name === "version"))
        this.db.exec(
          "ALTER TABLE studio_tombstones ADD COLUMN version INTEGER NOT NULL DEFAULT 0",
        );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  private validateKey(lane: string, key: string) {
    if (key !== lane && !key.startsWith(lane + "/"))
      throw new Error("存储位置与工作台不匹配");
  }
  get(raw: unknown) {
    const { lane, key } = locationSchema.parse(raw);
    this.validateKey(lane, key);
    const row = this.db
      .prepare(
        "SELECT lane,record_key AS key,value,version,updated_at AS updatedAt FROM studio_records WHERE lane=? AND record_key=?",
      )
      .get(lane, key) as Row | undefined;
    if (row) return { ...row, value: JSON.parse(row.value), deleted: false };
    const deleted = this.db
      .prepare(
        "SELECT version FROM studio_tombstones WHERE lane=? AND record_key=?",
      )
      .get(lane, key) as { version: number } | undefined;
    return deleted
      ? { lane, key, value: null, version: deleted.version, deleted: true }
      : undefined;
  }
  list(raw: unknown) {
    const { lane, prefix } = z
      .object({ lane: laneSchema, prefix: z.string() })
      .parse(raw);
    this.validateKey(lane, prefix);
    const rows = (
      this.db
        .prepare(
          "SELECT lane,record_key AS key,value,version,updated_at AS updatedAt FROM studio_records WHERE lane=? AND substr(record_key,1,length(?))=? ORDER BY updated_at DESC,record_key",
        )
        .all(lane, prefix, prefix) as unknown as Row[]
    ).map((row) => ({ ...row, value: JSON.parse(row.value), deleted: false }));
    const deleted = this.db
      .prepare(
        "SELECT lane,record_key AS key,version FROM studio_tombstones WHERE lane=? AND substr(record_key,1,length(?))=?",
      )
      .all(lane, prefix, prefix) as unknown as {
      lane: string;
      key: string;
      version: number;
    }[];
    return [
      ...rows,
      ...deleted.map((row) => ({ ...row, value: null, deleted: true })),
    ];
  }
  projectHeaders(raw: unknown) {
    const { lane } = z.object({ lane: laneSchema }).parse(raw);
    const prefix = lane + "/";
    const excluded = lane + "/library/";
    const rows = this.db
      .prepare(
        "SELECT lane,record_key AS key,version,updated_at AS updatedAt,coalesce(json_extract(value,'$.sku.productName'),json_extract(value,'$.topic.topicTitle'),'未命名') AS name FROM studio_records WHERE lane=? AND substr(record_key,1,length(?))=? AND substr(record_key,1,length(?))<>? ORDER BY updated_at DESC,record_key",
      )
      .all(lane, prefix, prefix, excluded, excluded);
    const deleted = this.db
      .prepare(
        "SELECT lane,record_key AS key,version FROM studio_tombstones WHERE lane=? AND substr(record_key,1,length(?))=? AND substr(record_key,1,length(?))<>?",
      )
      .all(lane, prefix, prefix, excluded, excluded);
    return [
      ...rows.map((row) => ({ ...row, value: null, deleted: false })),
      ...deleted.map((row) => ({ ...row, value: null, deleted: true })),
    ];
  }
  projectData(raw: unknown) {
    const { lane } = z.object({ lane: laneSchema }).parse(raw);
    const prefix = lane + "/";
    const excluded = lane + "/library/";
    const rows = this.db
      .prepare(
        "SELECT lane,record_key AS key,version,updated_at AS updatedAt,json_remove(value,'$.foreground','$.background') AS value FROM studio_records WHERE lane=? AND substr(record_key,1,length(?))=? AND substr(record_key,1,length(?))<>? ORDER BY updated_at DESC,record_key",
      )
      .all(lane, prefix, prefix, excluded, excluded) as unknown as Row[];
    return rows.map((row) => ({
      ...row,
      value: ProjectSnapshotSchema.parse(JSON.parse(row.value)),
    }));
  }
  saveProject(raw: unknown) {
    const {
      lane,
      value,
      requestId,
      expectedWorkspaceVersion,
      expectedProjectVersion,
    } = z
      .object({
        lane: laneSchema,
        value: ProjectSnapshotSchema,
        requestId: z.string().uuid().optional(),
        expectedWorkspaceVersion: z.number().int().nonnegative().optional(),
        expectedProjectVersion: z.number().int().nonnegative().optional(),
      })
      .parse(raw);
    const id = value.sku?.skuId ?? value.topic?.projectId;
    if (!id) throw new Error("工程缺少项目标识");
    return this.write({
      requestId,
      records: [
        { lane, key: lane, value, expectedVersion: expectedWorkspaceVersion },
        {
          lane,
          key: lane + "/" + encodeURIComponent(id),
          value,
          expectedVersion: expectedProjectVersion,
        },
      ],
    });
  }
  write(raw: unknown, options?: { maxRecords: 1000 }) {
    const { records, requestId } = z
      .object({
        requestId: z.string().uuid().optional(),
        // Only trusted internal pack import opts in; the public storage API keeps 100.
        records: z.array(recordSchema).min(1).max(options?.maxRecords ?? 100),
      })
      .parse(raw);
    const unique = new Set<string>();
    const prepared = records.map((record) => {
      this.validateKey(record.lane, record.key);
      const identity = record.lane + "\n" + record.key;
      if (unique.has(identity))
        throw new Error("同一批保存中出现重复的存储位置");
      unique.add(identity);
      let value: unknown;
      if (record.key.startsWith(record.lane + "/library/")) {
        const item = z
          .object({
            id: z.string().min(1),
            name: z.string(),
            value: z.unknown(),
          })
          .parse(record.value);
        if (record.key.startsWith(record.lane + "/library/metrics/"))
          item.value = MetricEntrySchema.parse(item.value);
        if (record.key.startsWith(record.lane + "/library/presenters/"))
          item.value = PresenterSchema.parse(item.value);
        if (record.key.startsWith(record.lane + "/library/products/")) {
          if (record.lane !== "commerce")
            throw new Error("商品库需要位于商品工作台");
          item.value = z
            .object({
              sku: SkuFactContractSchema,
              picture: ProjectSnapshotSchema.innerType().shape.foreground,
              category:z.enum(["beauty","food","home","fashion","tech","other"]).optional(),
              images:z.array(z.string()).max(5).optional(),
              targetAudience:z.string().max(1000).optional(),
              createdAt:z.string().optional(),
            })
            .parse(item.value);
        }
        value = item;
      } else {
        value = ProjectSnapshotSchema.parse(record.value);
        const project = value as z.infer<typeof ProjectSnapshotSchema>;
        if (
          record.lane === "commerce"
            ? !project.sku || !!project.topic
            : !project.topic || !!project.sku
        ) {
          throw new Error("工程制作资料与工作台类型不匹配");
        }
        const identity = project.sku?.skuId ?? project.topic?.projectId;
        if (
          project.timelineOverride &&
          (project.timelineOverride.scenario !== record.lane ||
            project.timelineOverride.projectId !== identity)
        ) {
          throw new Error("导入时间轴的工程标识与工作台类型不匹配");
        }
      }
      return { ...record, value };
    });
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const digest = createHash("sha256")
        .update(JSON.stringify(prepared))
        .digest("hex");
      if (requestId) {
        const previous = this.db
          .prepare("SELECT digest,result FROM studio_writes WHERE id=?")
          .get(requestId) as { digest: string; result: string } | undefined;
        if (previous) {
          if (previous.digest !== digest)
            throw new Error("重复保存请求的内容已变化");
          this.db.exec("COMMIT");
          return JSON.parse(previous.result);
        }
      }
      for (const record of prepared) {
        const existing = this.get(record);
        if (
          record.expectedVersion !== undefined &&
          (existing?.version ?? 0) !== record.expectedVersion
        ) {
          throw Object.assign(new Error("该工程已在其他窗口更新，请重新打开保存版本后再保存"),{statusCode:409});
        }
      }
      const put = this.db.prepare(
        "INSERT INTO studio_records(lane,record_key,value,version,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(lane,record_key) DO UPDATE SET value=excluded.value,version=excluded.version,updated_at=excluded.updated_at",
      );
      for (const record of prepared) {
        const revision = (this.get(record)?.version ?? 0) + 1;
        put.run(
          record.lane,
          record.key,
          JSON.stringify(record.value),
          revision,
          new Date().toISOString(),
        );
        if (!record.key.startsWith(record.lane + "/library/")) {
          const project = record.value as z.infer<typeof ProjectSnapshotSchema>;
          for (const delivery of project.deliveries)
            this.registerOutput(delivery.mp4Path);
        }
        this.db
          .prepare(
            "DELETE FROM studio_tombstones WHERE lane=? AND record_key=?",
          )
          .run(record.lane, record.key);
      }
      const result = prepared.map((record) => this.get(record)!);
      if (requestId)
        this.db
          .prepare("INSERT INTO studio_writes(id,digest,result) VALUES(?,?,?)")
          .run(requestId, digest, JSON.stringify(result));
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  remove(raw: unknown) {
    const location = locationSchema.parse(raw);
    this.validateKey(location.lane, location.key);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const keys = [location.key];
      if (
        !location.key.startsWith(location.lane + "/library/") &&
        location.key !== location.lane
      ) {
        const current = this.get({ lane: location.lane, key: location.lane });
        const project = current?.value as
          z.infer<typeof ProjectSnapshotSchema> | null | undefined;
        if (
          project &&
          location.lane +
            "/" +
            encodeURIComponent(
              project.sku?.skuId ?? project.topic?.projectId ?? "",
            ) ===
            location.key
        )
          keys.push(location.lane);
      }
      let removed = false;
      for (const key of keys) {
        const previous = this.get({ lane: location.lane, key });
        removed =
          Boolean(
            this.db
              .prepare(
                "DELETE FROM studio_records WHERE lane=? AND record_key=?",
              )
              .run(location.lane, key).changes,
          ) || removed;
        const revision = previous?.deleted
          ? previous.version
          : (previous?.version ?? 0) + 1;
        this.db
          .prepare(
            "INSERT INTO studio_tombstones(lane,record_key,version) VALUES(?,?,?) ON CONFLICT(lane,record_key) DO UPDATE SET version=excluded.version",
          )
          .run(location.lane, key, revision);
      }
      this.db.exec("COMMIT");
      return { removed };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  registerOutput(file: string,attachment=false) {
    if (
      !path.isAbsolute(file) ||
      (!file.toLowerCase().endsWith(".mp4")&&!(attachment&&/[.](json|srt|wav|zip)$/i.test(file))) ||
      /^[/\\]{2}/.test(file)
    )
      return;
    const resolved = path.resolve(file);
    this.db
      .prepare("INSERT OR IGNORE INTO studio_outputs(file) VALUES(?)")
      .run(process.platform === "win32" ? resolved.toLowerCase() : resolved);
  }
  hasOutput(file: string) {
    const resolved = path.resolve(file);
    return process.platform === "win32"
      ? Boolean(
          this.db
            .prepare("SELECT 1 FROM studio_outputs WHERE lower(file)=?")
            .get(resolved.toLowerCase()),
        )
      : Boolean(
          this.db
            .prepare("SELECT 1 FROM studio_outputs WHERE file=?")
            .get(resolved),
        );
  }
  registerAsset(file: string) {
    if (
      !path.isAbsolute(file) ||
      /^[/\\\\]{2}/.test(file) ||
      !/[.](png|jpe?g|webp|gif|svg|wav|mp3|m4a|aac|ogg|mp4|webm|mov|mkv)$/i.test(file)
    )
      return;
    const resolved = path.resolve(file);
    this.db
      .prepare("INSERT OR IGNORE INTO studio_assets(file) VALUES(?)")
      .run(process.platform === "win32" ? resolved.toLowerCase() : resolved);
  }
  hasAsset(file: string) {
    const resolved = path.resolve(file);
    return Boolean(
      this.db
        .prepare(
          process.platform === "win32"
            ? "SELECT 1 FROM studio_assets WHERE lower(file)=?"
            : "SELECT 1 FROM studio_assets WHERE file=?",
        )
        .get(process.platform === "win32" ? resolved.toLowerCase() : resolved),
    );
  }
  close() {
    this.db.close();
  }
}
