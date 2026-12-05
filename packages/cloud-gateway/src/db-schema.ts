import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * PostgreSQL Production Schema (Drizzle ORM) for Commercial Licensing & Credit Pool
 */
export const accountsTable = pgTable("accounts", {
  id: text("id").primaryKey(),
  licenseKey: text("license_key").notNull().unique(),
  planTier: text("plan_tier").notNull().default("pro"),
  maxDevices: integer("max_devices").notNull().default(2),
  availablePoints: integer("available_points").notNull().default(0),
  heldPoints: integer("held_points").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const deviceActivationsTable = pgTable("device_activations", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accountsTable.id),
  deviceFingerprint: text("device_fingerprint").notNull(),
  osPlatform: text("os_platform").notNull(),
  appVersion: text("app_version").notNull(),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const creditHoldsTable = pgTable("credit_holds", {
  id: text("id").primaryKey(),
  quoteId: text("quote_id").notNull(),
  accountId: text("account_id")
    .notNull()
    .references(() => accountsTable.id),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  points: integer("points").notNull(),
  status: text("status").notNull(), // "held" | "settled" | "refunded"
  modelId: text("model_id").notNull(),
  upstreamTaskId: text("upstream_task_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const creditLedgerEntriesTable = pgTable("credit_ledger_entries", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accountsTable.id),
  holdId: text("hold_id"),
  deltaPoints: integer("delta_points").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
