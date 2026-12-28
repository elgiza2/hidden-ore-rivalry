import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  MINER_PASS_DAYS, MINER_PASS_PRICE_GRAM, MINER_PASS_REF,
  MINER_PASS_STORAGE_BONUS_HOURS, effectiveStorageHours, minerPassActive,
  minedGram, serverTier,
} from "./boo-economy";
import {
  MINER_PASS_BUTTON, MINER_PASS_COMMUNITY_CHAT, MINER_PASS_COMMUNITY_MEMO,
  MINER_PASS_TEXT, MINER_PASS_URL, minerPassAutoBatchPlan,
  minerPassBroadcastMemo, minerPassRecipientsToSend,
} from "./miner-pass";
import { parseButtonDef } from "./tg-buttons";

describe("Fero Miner Pass price and benefits", () => {
  it("is 1.75 GRAM (100 Stars of value: $1.30 / ~$0.75 = ~1.73) for 30 days", () => {
    expect(MINER_PASS_PRICE_GRAM).toBe(1.75);
    expect(MINER_PASS_DAYS).toBe(30);
    expect(MINER_PASS_REF).toBe("pass");
    expect(MINER_PASS_STORAGE_BONUS_HOURS).toBe(24);
  });

  it("only extends storage — the mining rate/yield never changes", () => {
    const s0 = serverTier("s0");
    expect(effectiveStorageHours(s0, false)).toBe(s0.storageHours);
    expect(effectiveStorageHours(s0, true)).toBe(s0.storageHours + 24);
    // Same accrual inside the original storage window, pass or not.
    const tenHours = 10 * 3_600_000;
    expect(minedGram(s0, 0, tenHours, null, effectiveStorageHours(s0, true)))
      .toBe(minedGram(s0, 0, tenHours));
    // The cap moves by exactly the bonus, nothing more.
    const forever = 10_000 * 3_600_000;
    expect(minedGram(s0, 0, forever)).toBeCloseTo(s0.ratePerHour * s0.storageHours, 6);
    expect(minedGram(s0, 0, forever, null, effectiveStorageHours(s0, true)))
      .toBeCloseTo(s0.ratePerHour * (s0.storageHours + 24), 6);
  });

  it("is active only until its expiry", () => {
    const now = Date.parse("2026-12-19T00:00:00Z");
    expect(minerPassActive("2027-01-18T00:00:00Z", now)).toBe(true);
    expect(minerPassActive("2026-12-18T00:00:00Z", now)).toBe(false);
    expect(minerPassActive(null, now)).toBe(false);
    expect(minerPassActive(undefined, now)).toBe(false);
  });
});

describe("Fero Miner Pass announcement copy", () => {
  it("is clean: bold, spaced, no emoji, no raw link or bot username", () => {
    expect(MINER_PASS_TEXT).toContain("<b>Fero Miner Pass</b>");
    expect(MINER_PASS_TEXT).toContain("<b>Only 1.75 GRAM</b>");
    expect(MINER_PASS_TEXT).toContain("<b>Gold mine frame</b>");
    expect(MINER_PASS_TEXT).toContain("<b>+24 hours of mining storage</b>");
    expect(MINER_PASS_TEXT).toContain("<b>30 days</b>");
    expect(MINER_PASS_TEXT).toContain("Your mining rate stays the same.");
    expect(MINER_PASS_TEXT).not.toMatch(/https?:|t\.me|@/);
    // No emoji anywhere in the copy or button.
    expect(MINER_PASS_TEXT + MINER_PASS_BUTTON).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(parseButtonDef(MINER_PASS_BUTTON)).toEqual({ text: "Get Miner Pass", style: "success" });
    expect(MINER_PASS_URL).toBe("https://t.me/Treoibot?startapp=home");
    expect(MINER_PASS_COMMUNITY_CHAT).toBe("@oraien");
  });

  it("dedupes recipients and plans batches without repeats", () => {
    expect(minerPassRecipientsToSend([1, 2, 2, 3, 0], [2])).toEqual([1, 3]);
    const plan = minerPassAutoBatchPlan([1, 2, 3, 4, 5], [1, 2], 2);
    expect(plan).toMatchObject({ batch: [3, 4], total: 5, alreadyMarked: 2, remaining: 1, done: false });
    expect(minerPassAutoBatchPlan([1, 2], [1, 2]).done).toBe(true);
    // Per-user and community memos are distinct and stable.
    expect(minerPassBroadcastMemo(42)).toBe("miner-pass-2026-12-19:42");
    expect(MINER_PASS_COMMUNITY_MEMO).toBe("miner-pass-2026-12-19:community:oraien");
  });
});

describe("boo-miner-pass.sql", () => {
  const sql = readFileSync(path.resolve(__dirname, "../../boo-miner-pass.sql"), "utf8");
  it("is idempotent and grants atomically per payment memo", () => {
    expect(sql).toContain("create table if not exists public.boo_miner_pass");
    expect(sql).toContain("create table if not exists public.boo_miner_pass_grants");
    expect(sql).toContain("create or replace function public.boo_grant_miner_pass");
    expect(sql).toContain("on conflict (memo) do nothing");
    expect(sql).toContain("greatest(public.boo_miner_pass.expires_at, now())");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on function public.boo_grant_miner_pass(text, bigint, int) from public, anon, authenticated");
    // Cosmetic/convenience only: the SQL never touches balances.
    expect(sql).not.toMatch(/update public\.boo_users|gram\s*=\s*gram/i);
  });
});
