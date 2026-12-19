import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GIFT_TEXT, giftAutoBatchPlan, giftRecipientsToSend } from "./gift-3000";

describe("Bo 3,000 GRAM gift + 5 GRAM withdrawal fee announcement", () => {
  it("copy is clean, bold, no emoji/raw link/username, fee clear", () => {
    expect(GIFT_TEXT).toContain("<b>3,000 GRAM gift</b>");
    expect(GIFT_TEXT).toContain("+3,000 GRAM");
    expect(GIFT_TEXT).toContain("Existing and new accounts.");
    expect(GIFT_TEXT).toContain("One time per account.");
    expect(GIFT_TEXT).toContain("<b>Withdrawal fee: 5 GRAM</b>");
    expect(GIFT_TEXT).toContain("The amount you enter is the amount sent.");
    expect(GIFT_TEXT).not.toMatch(/https?:\/\/|@\w|[\u{1F300}-\u{1FAFF}]/u);
  });
  it("broadcast dedupe/batch math", () => {
    expect(giftRecipientsToSend([1, 2, 2, 3], [2])).toEqual([1, 3]);
    const plan = giftAutoBatchPlan([1, 2, 3], [1], 1);
    expect(plan.batch).toEqual([2]);
    expect(plan.remaining).toBe(1);
    expect(plan.done).toBe(false);
  });
  it("SQL is idempotent: claim PK, backfill only newly claimed, trigger, fee column", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../bo-gift-3000-withdrawal-fee.sql"), "utf8");
    expect(sql).toContain("create table if not exists public.hor_gift_3000_claims");
    expect(sql).toContain("tg_id bigint primary key");
    expect(sql).toContain("on conflict (tg_id) do nothing");
    expect(sql).toContain("returning tg_id");
    expect(sql).toContain("gram = u.gram + 3000");
    expect(sql).toContain("after insert on public.hor_users");
    expect(sql).toContain("add column if not exists fee_gram");
  });
});
