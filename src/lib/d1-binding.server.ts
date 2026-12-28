/** Cloudflare Worker env stash so server functions can read env.DB. */

const ENV_KEY = Symbol.for("bo.factory.workerEnv");

type WorkerEnv = Record<string, unknown> & { DB?: D1Like };

export type D1Like = {
  prepare: (query: string) => D1StatementLike;
  exec?: (query: string) => Promise<unknown>;
  batch?: (statements: D1StatementLike[]) => Promise<unknown>;
};

export type D1StatementLike = {
  bind: (...values: unknown[]) => D1StatementLike;
  first: <T = Record<string, unknown>>(col?: string) => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results?: T[]; success?: boolean }>;
  run: () => Promise<{ success?: boolean; meta?: { changes?: number; last_row_id?: number } }>;
};

export function stashWorkerEnv(env: unknown): void {
  const g = globalThis as typeof globalThis & { [ENV_KEY]?: WorkerEnv; DB?: D1Like };
  if (!env || typeof env !== "object") return;
  const workerEnv = env as WorkerEnv;
  g[ENV_KEY] = workerEnv;
  if (workerEnv.DB && typeof workerEnv.DB.prepare === "function") g.DB = workerEnv.DB;
  if (typeof process !== "undefined") {
    for (const [key, value] of Object.entries(workerEnv)) {
      if (typeof value === "string" && process.env[key] == null) process.env[key] = value;
    }
  }
}

export function setD1BindingForTests(db: D1Like | null): void {
  const g = globalThis as typeof globalThis & { [ENV_KEY]?: WorkerEnv; DB?: D1Like };
  if (!db) {
    delete g.DB;
    if (g[ENV_KEY]) delete g[ENV_KEY].DB;
    return;
  }
  g.DB = db;
  g[ENV_KEY] = { ...(g[ENV_KEY] ?? {}), DB: db };
}

export function getD1Binding(): D1Like | null {
  const g = globalThis as typeof globalThis & {
    [ENV_KEY]?: WorkerEnv;
    DB?: D1Like;
    __env__?: WorkerEnv;
  };
  const candidates = [g[ENV_KEY]?.DB, g.DB, g.__env__?.DB];
  for (const db of candidates) {
    if (db && typeof db.prepare === "function") return db;
  }
  return null;
}
