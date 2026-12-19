import { describe, expect, it } from "vitest";
import {
  PENDING_FEE_TEXT,
  PENDING_FEE_URL,
  pendingFeeMemo,
  pendingFeePaid,
  pendingFeePlan,
  type PendingWithdrawalRow,
} from "./pending-fee-notice";

const row = (id: string, tg_id: number, extra: Partial<PendingWithdrawalRow> = {}): PendingWithdrawalRow =>
  ({ id, tg_id, fee_source: null, fee_memo: null, risk_reasons: null, ...extra });

describe("Bo pending-withdrawal fee notice", () => {
  it("copy is clean, bold, private-only wording, no emoji/raw link/username", () => {
    expect(PENDING_FEE_TEXT).toContain("<b>Your withdrawal is pending</b>");
    expect(PENDING_FEE_TEXT).toContain("<b>5 GRAM verification fee</b>");
    expect(PENDING_FEE_TEXT).toContain("from your own wallet first.");
    expect(PENDING_FEE_TEXT).toContain("only after the fee is paid.");
    expect(PENDING_FEE_TEXT).not.toMatch(/https?:\/\/|@\w|[\u{1F300}-\u{1FAFF}]/u);
    expect(PENDING_FEE_URL).toBe("https://t.me/Ceyominibot?startapp=home");
  });

  it("fee-paid rule mirrors withdrawalFeePaid (memo column or legacy marker)", () => {
    expect(pendingFeePaid(row("a", 1))).toBe(false);
    expect(pendingFeePaid(row("a", 1, { fee_source: "wallet", fee_memo: "W:x" }))).toBe(true);
    expect(pendingFeePaid(row("a", 1, { risk_reasons: "withdrawal_fee_wallet:5:W:x" }))).toBe(true);
    expect(pendingFeePaid(row("a", 1, { fee_source: "wallet" }))).toBe(false);
    expect(pendingFeePaid(row("a", 1, { risk_reasons: "splitting" }))).toBe(false);
  });

  it("one message per user, all their ids marked, paid/marked excluded", () => {
    const rows = [
      row("w1", 1), row("w2", 1),                       // user 1: two pending -> one message
      row("w3", 2, { fee_source: "wallet", fee_memo: "W:y" }), // paid -> never notified
      row("w4", 3),                                     // already notified -> excluded
      row("w5", 4),
    ];
    const plan = pendingFeePlan(rows, ["w4"]);
    expect(plan.recipients).toEqual([
      { tgId: 1, withdrawalIds: ["w1", "w2"] },
      { tgId: 4, withdrawalIds: ["w5"] },
    ]);
    expect(plan.totalUsers).toBe(3);
    expect(plan.unnotifiedWithdrawals).toBe(3);
    expect(plan.remaining).toBe(0);
    expect(plan.done).toBe(true);
  });

  it("batch cap leaves the rest for the next tick; memo is per withdrawal", () => {
    const rows = [row("w1", 1), row("w2", 2), row("w3", 3)];
    const plan = pendingFeePlan(rows, [], 2);
    expect(plan.recipients.map((r) => r.tgId)).toEqual([1, 2]);
    expect(plan.remaining).toBe(1);
    expect(plan.done).toBe(false);
    expect(pendingFeeMemo("w1")).toBe("pending-fee-notice-2026-12-19:w1");
    expect(pendingFeeMemo("w1")).not.toBe(pendingFeeMemo("w2"));
  });

  it("nobody pending/unpaid -> done, no recipients", () => {
    const plan = pendingFeePlan([], []);
    expect(plan.recipients).toEqual([]);
    expect(plan.done).toBe(true);
  });
});
