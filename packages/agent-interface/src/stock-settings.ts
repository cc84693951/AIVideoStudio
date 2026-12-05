import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { STOCK_PROVIDERS } from "@platform/contracts";
import { studioStateRoot } from "./studio-paths.js";
const providerSchema = z.enum([
  "pixabay",
  "pexels",
  "coverr",
  "jamendo",
  "freesound",
]);
const envs = {
  pixabay: "PIXABAY_API_KEY",
  pexels: "PEXELS_API_KEY",
  coverr: "COVERR_API_KEY",
  jamendo: "JAMENDO_CLIENT_ID",
  freesound: "FREESOUND_API_KEY",
};
export class StockSettingsStore {
  private db: DatabaseSync;
  constructor(directory = studioStateRoot()) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(path.join(directory, "stock-settings.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS stock_keys(provider TEXT PRIMARY KEY, secret TEXT NOT NULL)",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS stock_results(id TEXT PRIMARY KEY,created INTEGER NOT NULL,value TEXT NOT NULL)",
    );
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS stock_cache(cache_key TEXT PRIMARY KEY,expires INTEGER NOT NULL,value TEXT NOT NULL)",
    );
  }
  key(provider: string) {
    const id = providerSchema.parse(provider);
    const saved = this.db
      .prepare("SELECT secret FROM stock_keys WHERE provider=?")
      .get(id) as { secret: string } | undefined;
    return saved?.secret || process.env[envs[id]]?.trim() || "";
  }
  status() {
    return STOCK_PROVIDERS.map((provider) => ({
      ...provider,
      configured: !provider.key || Boolean(this.key(provider.id)),
    }));
  }
  save(raw: unknown) {
    const request = z
      .object({ provider: providerSchema, key: z.string().trim().max(2000) })
      .parse(raw);
    if (request.key)
      this.db
        .prepare(
          "INSERT OR REPLACE INTO stock_keys(provider,secret) VALUES(?,?)",
        )
        .run(request.provider, request.key);
    else
      this.db
        .prepare("DELETE FROM stock_keys WHERE provider=?")
        .run(request.provider);
    this.db.prepare("DELETE FROM stock_cache").run();
    return this.status();
  }
  cached(key: string) {
    const row = this.db
      .prepare("SELECT value FROM stock_cache WHERE cache_key=? AND expires>?")
      .get(key, Date.now()) as { value: string } | undefined;
    return row ? JSON.parse(row.value) : undefined;
  }
  cache(key: string, value: unknown, ttlMs: number) {
    this.db.prepare("DELETE FROM stock_cache WHERE expires<=?").run(Date.now());
    this.db
      .prepare("INSERT OR REPLACE INTO stock_cache VALUES(?,?,?)")
      .run(key, Date.now() + ttlMs, JSON.stringify(value));
  }
  remember(items: import("./stock-media.js").StockItem[]) {
    this.db
      .prepare("DELETE FROM stock_results WHERE created<?")
      .run(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const put = this.db.prepare(
      "INSERT OR REPLACE INTO stock_results VALUES(?,?,?)",
    );
    for (const item of items)
      put.run(item.id, Date.now(), JSON.stringify(item));
  }
  result(id: string) {
    const row = this.db
      .prepare("SELECT value FROM stock_results WHERE id=?")
      .get(id) as { value: string } | undefined;
    return row
      ? (JSON.parse(row.value) as import("./stock-media.js").StockItem)
      : undefined;
  }
  close() {
    this.db.close();
  }
}
