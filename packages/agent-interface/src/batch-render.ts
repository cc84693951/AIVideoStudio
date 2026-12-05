import { studioStateRoot } from "./studio-paths.js";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { TimelineSpecSchema } from "@platform/contracts";
import { exportLocalVideo } from "./render-local.js";

const itemSchema = z.object({
  timeline: TimelineSpecSchema,
  foreground: z
    .string()
    .max(12 * 1024 * 1024)
    .optional(),
  background: z
    .string()
    .max(12 * 1024 * 1024)
    .optional(),
});
const batchSchema = z.object({
  requestId: z.string().uuid().optional(),
  items: z.array(itemSchema).min(1).max(30),
});
type QueueRow = {
  id: string;
  title: string;
  status: string;
  input: string;
  result: string | null;
  error: string | null;
  created: string;
  owner: number | null;
  batchId: string;
  lane: "commerce" | "topic";
};

export class BatchRenderer {
  private readonly db: DatabaseSync;
  private active = false;
  private closed = false;

  constructor(directory = studioStateRoot()) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(path.join(directory, "render-queue.sqlite"));
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
    this.db.exec(`CREATE TABLE IF NOT EXISTS render_queue (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL, input TEXT NOT NULL,
      result TEXT, error TEXT, created TEXT NOT NULL, owner INTEGER, batch_id TEXT NOT NULL DEFAULT '')`);
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS render_batches (id TEXT PRIMARY KEY, created TEXT NOT NULL, request_hash TEXT NOT NULL DEFAULT '')",
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const columns = this.db
        .prepare("PRAGMA table_info(render_queue)")
        .all() as { name: string }[];
      if (!columns.some((column) => column.name === "batch_id"))
        this.db.exec(
          "ALTER TABLE render_queue ADD COLUMN batch_id TEXT NOT NULL DEFAULT ''",
        );
      const batchColumns = this.db
        .prepare("PRAGMA table_info(render_batches)")
        .all() as { name: string }[];
      if (!batchColumns.some((column) => column.name === "request_hash"))
        this.db.exec(
          "ALTER TABLE render_batches ADD COLUMN request_hash TEXT NOT NULL DEFAULT ''",
        );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    const running = this.db
      .prepare("SELECT id,owner FROM render_queue WHERE status='running'")
      .all() as { id: string; owner: number | null }[];
    for (const row of running) {
      try {
        if (row.owner) {
          process.kill(row.owner, 0);
          continue;
        }
      } catch {
        /* The previous process no longer exists. */
      }
      this.db
        .prepare(
          "UPDATE render_queue SET status='interrupted', error=? WHERE id=?",
        )
        .run("软件在合成完成前退出，可重新开始本地合成。", row.id);
    }
    void this.drain();
  }

  list() {
    return (
      this.db
        .prepare(
          "SELECT id,title,status,result,error,created,batch_id AS batchId,json_extract(input,'$.timeline.scenario') AS lane FROM render_queue ORDER BY created DESC,rowid DESC",
        )
        .all() as Omit<QueueRow, "input">[]
    ).map((row) => ({
      ...row,
      result: row.result ? JSON.parse(row.result) : undefined,
    }));
  }

  add(raw: unknown) {
    const batch = batchSchema.parse(raw);
    const insert = this.db.prepare(
      "INSERT INTO render_queue (id,title,status,input,created,batch_id) VALUES (?,?, 'pending',?,?,?)",
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const batchId = batch.requestId ?? randomUUID();
      const digest = createHash("sha256")
        .update(JSON.stringify(batch.items))
        .digest("hex");
      const inserted = this.db
        .prepare(
          "INSERT OR IGNORE INTO render_batches (id,created,request_hash) VALUES (?,?,?)",
        )
        .run(batchId, new Date().toISOString(), digest);
      if (!inserted.changes) {
        const previous = this.db
          .prepare("SELECT request_hash FROM render_batches WHERE id=?")
          .get(batchId) as { request_hash: string };
        if (previous.request_hash && previous.request_hash !== digest)
          throw new Error("同一批任务的内容已变化，请创建新的批次");
      }
      if (inserted.changes)
        for (const item of batch.items) {
          insert.run(
            randomUUID(),
            item.timeline.title,
            JSON.stringify(item),
            new Date().toISOString(),
            batchId,
          );
        }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    void this.drain();
    return this.list();
  }

  update(raw: unknown) {
    const { id, action } = z
      .object({
        id: z.string().uuid(),
        action: z.enum(["cancel", "retry"]),
      })
      .parse(raw);
    const statuses =
      action === "cancel" ? ["pending"] : ["failed", "interrupted"];
    const status = action === "cancel" ? "cancelled" : "pending";
    const statement = this.db.prepare(
      "UPDATE render_queue SET status=?,error=NULL WHERE id=? AND status IN (" +
        statuses.map(() => "?").join(",") +
        ")",
    );
    if (!statement.run(status, id, ...statuses).changes) {
      throw new Error("任务状态已变化，请刷新队列。正在合成的任务需等待完成。");
    }
    void this.drain();
    return this.list();
  }

  private async drain() {
    if (this.active || this.closed) return;
    this.active = true;
    try {
      while (!this.closed) {
        // A transaction prevents two service instances from claiming the same task.
        this.db.exec("BEGIN IMMEDIATE");
        let row: QueueRow | undefined;
        try {
          row = this.db
            .prepare(
              "SELECT * FROM render_queue WHERE status='pending' ORDER BY created,rowid LIMIT 1",
            )
            .get() as QueueRow | undefined;
          if (row)
            this.db
              .prepare(
                "UPDATE render_queue SET status='running',owner=? WHERE id=?",
              )
              .run(process.pid, row.id);
          this.db.exec("COMMIT");
        } catch (error) {
          this.db.exec("ROLLBACK");
          throw error;
        }
        if (!row) break;
        try {
          const result = await exportLocalVideo(JSON.parse(row.input));
          this.db
            .prepare(
              "UPDATE render_queue SET status='succeeded',result=?,error=NULL WHERE id=?",
            )
            .run(JSON.stringify(result), row.id);
        } catch (error) {
          this.db
            .prepare(
              "UPDATE render_queue SET status='failed',error=? WHERE id=?",
            )
            .run(
              error instanceof Error ? error.message : String(error),
              row.id,
            );
        }
      }
    } finally {
      this.active = false;
      if (this.closed) this.db.close();
    }
  }

  close() {
    this.closed = true;
    if (!this.active) this.db.close();
  }
}
