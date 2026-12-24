import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { shouldUseD1 } from "@/factory/db-backend";
import { FACTORY_APPS } from "@/factory/apps";
import { gameRewardMemo } from "@/factory/games";
import { createD1Admin, ensureFactoryD1Schema, resetFactoryD1SchemaFlag } from "./d1-client.server";
import { FACTORY_D1_SQL } from "./d1-schema-sql";
import { FACTORY_D1_TABLES, splitSqlStatements } from "./d1-schema";
import { createMemoryD1 } from "./d1-sqlite-mock";
import { normalizeChannelId } from "./withdrawal-channel.server";

async function fresh() {
  resetFactoryD1SchemaFlag();
  const db = createMemoryD1();
  await ensureFactoryD1Schema(db, FACTORY_D1_SQL);
  return { db, sb: createD1Admin(db) };
}

afterEach(() => {
  resetFactoryD1SchemaFlag();
});

describe("factory D1 schema", () => {
  it("defines all 15 hor_* tables and never adds the gift or 5 GRAM fee", () => {
    const sql = readFileSync(path.resolve("sql/factory-init-d1.sql"), "utf8");
    expect(FACTORY_D1_TABLES).toHaveLength(15);
    for (const table of FACTORY_D1_TABLES) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(sql).toContain("verified INTEGER");
    expect(sql).toContain("verified_at TEXT");
    expect(sql).toContain("tx_hash TEXT");
    expect(sql).toContain("payout_error TEXT");
    expect(sql).toContain("fee_gram REAL NOT NULL DEFAULT 0");
    expect(sql).not.toMatch(/hor_gift_3000/);
    expect(sql).not.toMatch(/gift_gram|GIFT_GRAM/);
    expect(sql).not.toMatch(/withdrawal_fee_gram/);
    expect(FACTORY_D1_SQL).toContain("hor_users");
    expect(splitSqlStatements(sql).length).toBeGreaterThan(15);
  });
});

describe("D1 backend selection", () => {
  it("keeps Bo on Supabase and sends factory apps to D1", () => {
    expect(shouldUseD1({ slug: "bo", hasBinding: false })).toBe(false);
    expect(shouldUseD1({ slug: "nile", hasBinding: false })).toBe(true);
    expect(shouldUseD1({ slug: "bo", hasBinding: true })).toBe(true);
  });
});

describe("D1 adapter flows", () => {
  it("creates a user, mines, verifies once, and records the payment", async () => {
    const { sb } = await fresh();
    const created = await sb
      .from("hor_users")
      .insert({ tg_id: 101, username: "nileuser", first_name: "Nile", mining_from: null })
      .select("*")
      .single();
    expect(created.error).toBeNull();
    expect(created.data.tg_id).toBe(101);
    expect(created.data.verified).toBe(false);
    expect(created.data.gram).toBe(0);

    const pay = await sb.from("hor_payments").insert({
      memo: "GRAM-V-verify-101-abcdef",
      tg_id: 101,
      kind: "V",
      ref: "verify",
      amount: FACTORY_APPS.nile!.verificationFeeTon,
    });
    expect(pay.error).toBeNull();

    const verified = await sb
      .from("hor_users")
      .update({
        verified: true,
        verified_at: "2026-12-24T12:00:00.000Z",
        mining_from: "2026-12-24T12:00:00.000Z",
      })
      .eq("tg_id", 101)
      .select("*")
      .maybeSingle();
    expect(verified.data.verified).toBe(true);
    expect(verified.data.verified_at).toBe("2026-12-24T12:00:00.000Z");

    const mined = await sb
      .from("hor_users")
      .update({ gram: 0.0123, mining_from: "2026-12-24T13:00:00.000Z" })
      .eq("tg_id", 101)
      .eq("updated_at", verified.data.updated_at)
      .select("*");
    expect(mined.data).toHaveLength(1);
    expect(Number(mined.data[0].gram)).toBeCloseTo(0.0123);

    const replay = await sb.from("hor_payments").insert({
      memo: "GRAM-V-verify-101-abcdef",
      tg_id: 101,
      kind: "V",
      ref: "verify",
      amount: 0.05,
    });
    expect(replay.error?.message ?? "").toMatch(/unique|constraint/i);
  });

  it("pays a game reward once per memo and claims a task once", async () => {
    const { sb } = await fresh();
    await sb.from("hor_users").insert({ tg_id: 202, username: "gamer", verified: true, gram: 0 });
    const memo = gameRewardMemo(202, "tap", "2026-12-24");
    const first = await sb.from("hor_profit_ledger").insert({
      source: "factory_game",
      amount_gram: 0,
      tg_id: 202,
      memo,
    });
    expect(first.error).toBeNull();
    const second = await sb.from("hor_profit_ledger").insert({
      source: "factory_game",
      amount_gram: 0,
      tg_id: 202,
      memo,
    });
    expect(second.error?.message ?? "").toMatch(/unique|constraint/i);

    const task = await sb
      .from("hor_tasks")
      .insert({
        title: "Open Sahara Mine",
        url: "https://t.me/Notmineriobot?startapp=home",
        active: true,
        sort: 20,
      })
      .select("*")
      .single();
    expect(task.data.id).toBeTruthy();
    const claim = await sb.from("hor_task_claims").insert({ tg_id: 202, task_id: task.data.id });
    expect(claim.error).toBeNull();
    const again = await sb.from("hor_task_claims").insert({ tg_id: 202, task_id: task.data.id });
    expect(again.error?.message ?? "").toMatch(/unique|constraint/i);
    const done = await sb
      .from("hor_task_claims")
      .select("task_id", { count: "exact", head: true })
      .eq("tg_id", 202);
    expect(done.count).toBe(1);
  });

  it("opens contests, stores a withdrawal, and keeps fee_gram at 0", async () => {
    const { sb } = await fresh();
    await sb.from("hor_users").insert({
      tg_id: 303,
      username: "miner",
      verified: true,
      gram: 0.04,
      wallet_address: "UQTEST",
    });
    const contest = await sb
      .from("hor_contests")
      .insert({
        kind: "invites",
        starts_at: "2026-12-24T00:00:00.000Z",
        ends_at: "2027-01-07T00:00:00.000Z",
        status: "open",
      })
      .select("*")
      .single();
    expect(contest.data.kind).toBe("invites");
    const open = await sb
      .from("hor_contests")
      .select("id")
      .eq("kind", "invites")
      .eq("status", "open")
      .maybeSingle();
    expect(open.data.id).toBe(contest.data.id);

    const wd = await sb
      .from("hor_withdrawals")
      .insert({
        tg_id: 303,
        coin: "gram",
        amount: 0.04,
        address: "UQTEST",
        status: "pending",
        review_verdict: "checking",
      })
      .select("*")
      .single();
    expect(wd.error).toBeNull();
    expect(Number(wd.data.fee_gram)).toBe(0);
    expect(wd.data.tx_hash).toBeNull();
    expect(wd.data.payout_error).toBeNull();

    const pending = await sb
      .from("hor_withdrawals")
      .select("id,amount,status")
      .eq("coin", "gram")
      .eq("status", "pending")
      .lte("amount", 0.05)
      .or("review_verdict.is.null,review_verdict.neq.checking");
    expect(pending.data).toHaveLength(0);

    const ready = await sb
      .from("hor_withdrawals")
      .update({ review_verdict: "approve" })
      .eq("id", wd.data.id)
      .select("id,review_verdict")
      .maybeSingle();
    expect(ready.data.review_verdict).toBe("approve");
  });

  it("records ad views and pages contest scores", async () => {
    const { sb } = await fresh();
    await sb.from("hor_users").insert({ tg_id: 404, verified: true });
    await sb.from("hor_ad_views").insert({ tg_id: 404, purpose: "mine", clicked: true });
    const ads = await sb
      .from("hor_ad_views")
      .select("id", { count: "exact", head: true })
      .eq("tg_id", 404)
      .eq("clicked", true);
    expect(ads.count).toBe(1);
    const page = await sb.from("hor_users").select("tg_id").order("tg_id").range(0, 999);
    expect(page.data.map((r: { tg_id: number }) => r.tg_id)).toContain(404);
  });
});

describe("private proof channel ids", () => {
  it("keeps numeric chat ids numeric and leaves invite hashes unused as chat ids", () => {
    expect(normalizeChannelId("-1001234567890")).toBe(-1001234567890);
    expect(normalizeChannelId("@bogramio")).toBe("@bogramio");
    expect(String(normalizeChannelId("https://t.me/+woJ49mwdo7oxNDU0"))).toContain(
      "+woJ49mwdo7oxNDU0",
    );
  });
});
