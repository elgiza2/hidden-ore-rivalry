/** PostgREST-shaped query client backed by Cloudflare D1. */
import { BOOLEAN_COLUMNS, UUID_TABLES, splitSqlStatements } from "./d1-schema";
import type { D1Like } from "./d1-binding.server";

type Row = Record<string, unknown>;
type Filter =
  | { kind: "cmp"; col: string; op: string; value: unknown }
  | { kind: "in"; col: string; values: unknown[] }
  | { kind: "is"; col: string; value: null | boolean }
  | { kind: "not"; col: string; op: string; value: unknown }
  | { kind: "or"; expr: string }
  | { kind: "ilike"; col: string; value: string };

type Result = { data: unknown; error: { message: string } | null; count: number | null };

const IDENT = /^[a-z_][a-z0-9_]*$/i;

function ident(name: string): string {
  if (!IDENT.test(name)) throw new Error(`invalid identifier: ${name}`);
  return `"${name}"`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  return crypto.randomUUID();
}

function toSqlValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  return value;
}

function fromSqlRow(table: string, row: Row | null): Row | null {
  if (!row) return null;
  const bools = BOOLEAN_COLUMNS[table] ?? [];
  const out: Row = { ...row };
  for (const col of bools) {
    if (col in out && out[col] != null) out[col] = Boolean(Number(out[col]));
  }
  return out;
}

function parseSelect(cols: string): string {
  const raw = cols.trim() || "*";
  if (raw === "*") return "*";
  return raw
    .split(",")
    .map((part) => ident(part.trim()))
    .join(", ");
}

function parseOr(expr: string): { sql: string; values: unknown[] } {
  const parts = expr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const values: unknown[] = [];
  const sql = parts
    .map((part) => {
      const m = /^([a-z_][a-z0-9_]*)\.(is|eq|neq|gt|gte|lt|lte)\.(.*)$/i.exec(part);
      if (!m) throw new Error(`unsupported or filter: ${part}`);
      const col = ident(m[1]!);
      const op = m[2]!.toLowerCase();
      const raw = m[3]!;
      if (op === "is") {
        if (raw === "null") return `${col} IS NULL`;
        if (raw === "true") return `${col} IS TRUE`;
        if (raw === "false") return `${col} IS FALSE`;
        throw new Error(`unsupported is filter: ${part}`);
      }
      values.push(toSqlValue(raw === "true" ? true : raw === "false" ? false : raw));
      const map: Record<string, string> = {
        eq: "=",
        neq: "<>",
        gt: ">",
        gte: ">=",
        lt: "<",
        lte: "<=",
      };
      return `${col} ${map[op]} ?`;
    })
    .join(" OR ");
  return { sql: `(${sql})`, values };
}

function applySmallWithdrawalApprove(table: string, row: Row): Row {
  if (table !== "hor_withdrawals") return row;
  const amount = Number(row.amount);
  const verdict = row.review_verdict == null ? null : String(row.review_verdict);
  const err = row.payout_error == null ? null : String(row.payout_error);
  if (
    row.coin === "gram" &&
    (row.status ?? "pending") === "pending" &&
    amount > 0 &&
    amount <= 0.05 &&
    verdict !== "checking" &&
    (verdict === "frozen_review" ||
      verdict === "owner_hold" ||
      verdict === "hold" ||
      (err != null && (err.startsWith("frozen:") || err.startsWith("held:"))))
  ) {
    return {
      ...row,
      review_verdict: "approve",
      payout_error:
        err && (err.startsWith("frozen:") || err.startsWith("held:")) ? null : row.payout_error,
    };
  }
  return row;
}

function prepareInsertRow(table: string, input: Row): Row {
  let row = { ...input };
  if (UUID_TABLES.has(table) && (row.id == null || row.id === "")) row.id = newId();
  if (row.created_at == null && table !== "hor_task_claims") row.created_at = nowIso();
  if (
    (table === "hor_users" ||
      table === "hor_miner_pass" ||
      table.startsWith("hor_referral_contest")) &&
    row.updated_at == null
  ) {
    row.updated_at = nowIso();
  }
  if (table === "hor_withdrawals" && row.fee_gram == null) row.fee_gram = 0;
  row = applySmallWithdrawalApprove(table, row);
  return row;
}

class D1Query implements PromiseLike<Result> {
  private table: string;
  private db: D1Like;
  private before: () => Promise<void>;
  private action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectCols = "*";
  private countExact = false;
  private head = false;
  private payload: Row[] = [];
  private patch: Row = {};
  private filters: Filter[] = [];
  private orders: { col: string; ascending: boolean }[] = [];
  private limitN: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private wantReturn = false;
  private singleMode: "none" | "single" | "maybe" = "none";
  private upsertConflict: string | null = null;
  private upsertIgnore = false;

  constructor(db: D1Like, table: string, before: () => Promise<void> = async () => {}) {
    this.db = db;
    this.table = table;
    this.before = before;
    ident(table);
  }

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    this.selectCols = cols;
    this.wantReturn = true;
    if (opts?.count === "exact") this.countExact = true;
    if (opts?.head) this.head = true;
    if (this.action === "select") this.action = "select";
    return this;
  }

  insert(values: Row | Row[]) {
    this.action = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }

  update(values: Row) {
    this.action = "update";
    this.patch = values;
    return this;
  }

  upsert(values: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.action = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    this.upsertConflict = opts?.onConflict ?? null;
    this.upsertIgnore = !!opts?.ignoreDuplicates;
    return this;
  }

  delete() {
    this.action = "delete";
    return this;
  }

  eq(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: "=", value });
    return this;
  }
  neq(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: "<>", value });
    return this;
  }
  gt(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: ">", value });
    return this;
  }
  gte(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: ">=", value });
    return this;
  }
  lt(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: "<", value });
    return this;
  }
  lte(col: string, value: unknown) {
    this.filters.push({ kind: "cmp", col, op: "<=", value });
    return this;
  }
  in(col: string, values: unknown[]) {
    this.filters.push({ kind: "in", col, values });
    return this;
  }
  is(col: string, value: null | boolean) {
    this.filters.push({ kind: "is", col, value });
    return this;
  }
  not(col: string, op: string, value: unknown) {
    this.filters.push({ kind: "not", col, op, value });
    return this;
  }
  or(expr: string) {
    this.filters.push({ kind: "or", expr });
    return this;
  }
  ilike(col: string, value: string) {
    this.filters.push({ kind: "ilike", col, value });
    return this;
  }
  like(col: string, value: string) {
    this.filters.push({ kind: "ilike", col, value });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }
  single() {
    this.singleMode = "single";
    return this;
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return this.execute().then(onfulfilled, onrejected);
  }

  private whereSql(): { sql: string; values: unknown[] } {
    const values: unknown[] = [];
    const parts: string[] = [];
    for (const f of this.filters) {
      if (f.kind === "cmp") {
        parts.push(`${ident(f.col)} ${f.op} ?`);
        values.push(toSqlValue(f.value));
      } else if (f.kind === "in") {
        if (!f.values.length) {
          parts.push("0");
        } else {
          parts.push(`${ident(f.col)} IN (${f.values.map(() => "?").join(", ")})`);
          values.push(...f.values.map(toSqlValue));
        }
      } else if (f.kind === "is") {
        if (f.value === null) parts.push(`${ident(f.col)} IS NULL`);
        else parts.push(`${ident(f.col)} IS ${f.value ? "TRUE" : "FALSE"}`);
      } else if (f.kind === "not") {
        if (f.op === "is" && f.value === null) parts.push(`${ident(f.col)} IS NOT NULL`);
        else {
          parts.push(`NOT (${ident(f.col)} ${f.op === "eq" ? "=" : f.op} ?)`);
          values.push(toSqlValue(f.value));
        }
      } else if (f.kind === "or") {
        const parsed = parseOr(f.expr);
        parts.push(parsed.sql);
        values.push(...parsed.values);
      } else if (f.kind === "ilike") {
        parts.push(`LOWER(${ident(f.col)}) LIKE LOWER(?)`);
        values.push(f.value);
      }
    }
    return { sql: parts.length ? ` WHERE ${parts.join(" AND ")}` : "", values };
  }

  private orderLimitSql(): string {
    let sql = "";
    if (this.orders.length) {
      sql += ` ORDER BY ${this.orders.map((o) => `${ident(o.col)} ${o.ascending ? "ASC" : "DESC"}`).join(", ")}`;
    }
    if (this.rangeFrom != null && this.rangeTo != null) {
      sql += ` LIMIT ${Math.max(0, this.rangeTo - this.rangeFrom + 1)} OFFSET ${Math.max(0, this.rangeFrom)}`;
    } else if (this.limitN != null) {
      sql += ` LIMIT ${Math.max(0, this.limitN)}`;
    }
    return sql;
  }

  private async all(sql: string, values: unknown[]): Promise<Row[]> {
    const stmt = this.db.prepare(sql).bind(...values);
    const res = await stmt.all<Row>();
    return (res.results ?? []).map((row) => fromSqlRow(this.table, row)!);
  }

  private finish(
    rows: Row[],
    count: number | null,
    error: { message: string } | null = null,
  ): Result {
    if (error) return { data: null, error, count };
    if (this.head) return { data: null, error: null, count };
    if (this.singleMode === "maybe") {
      if (rows.length > 1)
        return { data: null, error: { message: "multiple rows returned" }, count };
      return { data: rows[0] ?? null, error: null, count };
    }
    if (this.singleMode === "single") {
      if (rows.length !== 1)
        return {
          data: null,
          error: { message: rows.length ? "multiple rows returned" : "no rows returned" },
          count,
        };
      return { data: rows[0], error: null, count };
    }
    return { data: rows, error: null, count };
  }

  private async execute(): Promise<Result> {
    try {
      await this.before();
      if (this.action === "select") {
        const where = this.whereSql();
        let count: number | null = null;
        if (this.countExact) {
          const counted = await this.all(
            `SELECT COUNT(*) AS n FROM ${ident(this.table)}${where.sql}`,
            where.values,
          );
          count = Number(counted[0]?.n ?? 0);
        }
        if (this.head) return this.finish([], count);
        const rows = await this.all(
          `SELECT ${parseSelect(this.selectCols)} FROM ${ident(this.table)}${where.sql}${this.orderLimitSql()}`,
          where.values,
        );
        return this.finish(rows, count);
      }

      if (this.action === "insert" || this.action === "upsert") {
        const inserted: Row[] = [];
        for (const raw of this.payload) {
          const row = prepareInsertRow(this.table, raw);
          const cols = Object.keys(row).filter((k) => row[k] !== undefined);
          const placeholders = cols.map(() => "?").join(", ");
          const values = cols.map((k) => toSqlValue(row[k]));
          let sql = `INSERT INTO ${ident(this.table)} (${cols.map(ident).join(", ")}) VALUES (${placeholders})`;
          if (this.action === "upsert") {
            const conflict = this.upsertConflict ?? defaultConflict(this.table);
            if (this.upsertIgnore) sql += ` ON CONFLICT(${conflict}) DO NOTHING`;
            else {
              const updates = cols
                .filter((c) => c !== conflict)
                .map((c) => `${ident(c)} = excluded.${ident(c)}`);
              sql += updates.length
                ? ` ON CONFLICT(${conflict}) DO UPDATE SET ${updates.join(", ")}`
                : ` ON CONFLICT(${conflict}) DO NOTHING`;
            }
          }
          if (this.wantReturn) sql += ` RETURNING ${parseSelect(this.selectCols)}`;
          if (this.wantReturn) {
            const rows = await this.all(sql, values);
            inserted.push(...rows);
          } else {
            await this.db
              .prepare(sql)
              .bind(...values)
              .run();
          }
        }
        if (!this.wantReturn) return { data: null, error: null, count: null };
        return this.finish(inserted, null);
      }

      if (this.action === "update") {
        const patch = applySmallWithdrawalApprove(this.table, { ...this.patch });
        if (
          (this.table === "hor_users" ||
            this.table === "hor_miner_pass" ||
            this.table === "hor_referral_contests" ||
            this.table === "hor_referral_contest_winners") &&
          patch.updated_at == null
        ) {
          patch.updated_at = nowIso();
        }
        const cols = Object.keys(patch).filter((k) => patch[k] !== undefined);
        if (!cols.length) return { data: this.wantReturn ? [] : null, error: null, count: null };
        const where = this.whereSql();
        const values = [...cols.map((k) => toSqlValue(patch[k])), ...where.values];
        let sql = `UPDATE ${ident(this.table)} SET ${cols.map((c) => `${ident(c)} = ?`).join(", ")}${where.sql}`;
        if (this.wantReturn) {
          sql += ` RETURNING ${parseSelect(this.selectCols)}`;
          const rows = await this.all(sql, values);
          return this.finish(rows, null);
        }
        await this.db
          .prepare(sql)
          .bind(...values)
          .run();
        return { data: null, error: null, count: null };
      }

      const where = this.whereSql();
      let sql = `DELETE FROM ${ident(this.table)}${where.sql}`;
      if (this.wantReturn) {
        sql += ` RETURNING ${parseSelect(this.selectCols)}`;
        const rows = await this.all(sql, where.values);
        return this.finish(rows, null);
      }
      await this.db
        .prepare(sql)
        .bind(...where.values)
        .run();
      return { data: null, error: null, count: null };
    } catch (e) {
      return {
        data: null,
        error: { message: e instanceof Error ? e.message : String(e) },
        count: null,
      };
    }
  }
}

function defaultConflict(table: string): string {
  if (table === "hor_users" || table === "hor_admins" || table === "hor_miner_pass") return "tg_id";
  if (table === "hor_payments" || table === "hor_miner_pass_grants") return "memo";
  if (table === "hor_task_claims") return "tg_id, task_id";
  if (table === "hor_referral_contests") return "contest_key";
  if (table === "hor_profit_ledger" || table === "hor_referral_contest_announcements")
    return "memo";
  return "id";
}

async function grantMinerPass(db: D1Like, args: { _memo: string; _tg: number; _days: number }) {
  const memo = String(args._memo ?? "");
  const tg = Number(args._tg);
  const days = Number(args._days);
  if (!/^GRAM-P-pass-[0-9]+-[a-z0-9]{6,16}$/.test(memo)) throw new Error("invalid miner pass memo");
  if (!(days >= 1 && days <= 366)) throw new Error("invalid miner pass days");
  const existing = await db
    .prepare(`SELECT memo FROM hor_miner_pass_grants WHERE memo = ?`)
    .bind(memo)
    .first<{ memo: string }>();
  if (existing) {
    const row = await db
      .prepare(`SELECT expires_at FROM hor_miner_pass WHERE tg_id = ?`)
      .bind(tg)
      .first<{ expires_at: string }>();
    return row?.expires_at ?? null;
  }
  await db
    .prepare(
      `INSERT INTO hor_miner_pass_grants (memo, tg_id, days, created_at) VALUES (?, ?, ?, ?)`,
    )
    .bind(memo, tg, days, nowIso())
    .run();
  const current = await db
    .prepare(`SELECT expires_at FROM hor_miner_pass WHERE tg_id = ?`)
    .bind(tg)
    .first<{ expires_at: string }>();
  const base = Math.max(Date.now(), current?.expires_at ? Date.parse(current.expires_at) : 0);
  const expires = new Date(base + days * 86_400_000).toISOString();
  if (current) {
    await db
      .prepare(`UPDATE hor_miner_pass SET expires_at = ?, updated_at = ? WHERE tg_id = ?`)
      .bind(expires, nowIso(), tg)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO hor_miner_pass (tg_id, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?)`,
      )
      .bind(tg, expires, nowIso(), nowIso())
      .run();
  }
  return expires;
}

let schemaReady: Promise<void> | null = null;

export async function ensureFactoryD1Schema(db: D1Like, sqlText: string): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const probe = await db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hor_users'`)
        .first();
      if (probe) return;
      for (const stmt of splitSqlStatements(sqlText)) {
        await db.prepare(stmt).run();
      }
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  await schemaReady;
}

export function resetFactoryD1SchemaFlag() {
  schemaReady = null;
}

export function createD1Admin(db: D1Like, before: () => Promise<void> = async () => {}) {
  return {
    from(table: string) {
      return new D1Query(db, table, before);
    },
    async rpc(name: string, args: Record<string, unknown>) {
      try {
        await before();
        if (name !== "hor_grant_miner_pass")
          return { data: null, error: { message: `unknown rpc ${name}` } };
        const data = await grantMinerPass(
          db,
          args as { _memo: string; _tg: number; _days: number },
        );
        return { data, error: null };
      } catch (e) {
        return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
      }
    },
  };
}

export function createEmptyPublicAdmin() {
  return {
    from() {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return q;
    },
  };
}
