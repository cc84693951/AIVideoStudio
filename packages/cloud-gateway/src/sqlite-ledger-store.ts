import { createRequire } from "node:module";
import type { DatabaseSync } from "node:sqlite";

export class SqliteLedgerStore {
  private readonly db: DatabaseSync;

  constructor(databasePath: string) {
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
    this.db = new DatabaseSync(databasePath);
    this.db.exec("PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS ledger_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)");
  }

  read(): string | undefined {
    const row = this.db.prepare("SELECT body FROM ledger_state WHERE id=1").get();
    return typeof row?.body === "string" ? row.body : undefined;
  }

  update<T>(apply: (snapshot: string | undefined) => { result: T; snapshot: string }): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const { result, snapshot } = apply(this.read());
      this.db.prepare("INSERT INTO ledger_state (id,body) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body").run(snapshot);
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  close() { this.db.close(); }
}
