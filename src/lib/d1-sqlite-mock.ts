/** In-memory D1 mock backed by node:sqlite for adapter tests. */
import { createRequire } from "node:module";
import type { D1Like, D1StatementLike } from "./d1-binding.server";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec: (sql: string) => void;
    prepare: (sql: string) => {
      get: (...values: unknown[]) => Record<string, unknown> | undefined;
      all: (...values: unknown[]) => Record<string, unknown>[];
      run: (...values: unknown[]) => { changes?: number; lastInsertRowid?: number };
    };
  };
};

class SqliteStatement implements D1StatementLike {
  constructor(
    private db: InstanceType<typeof DatabaseSync>,
    private sql: string,
    private values: unknown[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new SqliteStatement(this.db, this.sql, values);
  }

  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...(this.values as never[])) as
      Record<string, unknown> | undefined;
    if (!row) return null;
    if (col) return (row[col] as T) ?? null;
    return row as T;
  }

  async all<T = Record<string, unknown>>() {
    const results = this.db.prepare(this.sql).all(...(this.values as never[])) as T[];
    return { results, success: true };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...(this.values as never[]));
    return {
      success: true,
      meta: { changes: Number(info.changes ?? 0), last_row_id: Number(info.lastInsertRowid ?? 0) },
    };
  }
}

export function createMemoryD1(): D1Like & { raw: InstanceType<typeof DatabaseSync> } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  return {
    raw,
    prepare(query: string) {
      return new SqliteStatement(raw, query);
    },
    async exec(query: string) {
      raw.exec(query);
      return { count: 1, duration: 0 };
    },
  };
}
