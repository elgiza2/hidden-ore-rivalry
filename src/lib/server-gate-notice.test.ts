import { describe, expect, it } from "vitest";
import {
  SERVER_GATE_TEXT,
  SERVER_GATE_URL,
  serverGateMemo,
  serverGatePlan,
} from "./server-gate-notice";
import type { PendingWithdrawalRow } from "./pending-fee-notice";

const row = (id: string, tg_id: number, extra: Partial<PendingWithdrawalRow> = {}): PendingWithdrawalRow =>
  ({ id, tg_id, fee_source: "wallet", fee_memo: `W:${id}`, risk_reasons: null, ...extra });

describe("Bo server-gate notice (fee paid, buy 5 GRAM server)", () => {
  it("copy is clean, bold, private-only wording, no emoji/raw link/username", () => {
    expect(SERVER_GATE_TEXT).toContain("<b>Your withdrawal is pending</b>");
    expect(SERVER_GATE_TEXT).toContain("<b>5 GRAM verification fee</b>");
    expect(SERVER_GATE_TEXT).toContain("buy a <b>5 GRAM server</b>");
    expect(SERVER_GATE_TEXT).toContain("only after the server is bought.");
    expect(SERVER_GATE_TEXT).not.toMatch(/https?:\/\/|@\w|[\u{1F300}-\u{1FAFF}]/u);
    expect(SERVER_GATE_URL).toBe("https://t.me/Ceyominibot?startapp=servers");
  });

  it("only fee-paid users without a qualifying server are notified, once per user", () => {
    const rows = [
      row("w1", 1), row("w2", 1),                        // user 1: two pending -> one message
      row("w3", 2, { fee_source: null, fee_memo: null }), // fee unpaid -> fee notice, not this
      row("w4", 3),                                      // already bought server -> excluded
      row("w5", 4),                                      // already notified -> excluded
      row("w6", 5, { fee_source: null, fee_memo: null, risk_reasons: "withdrawal_fee_wallet:5:W:x" }),
    ];
    const plan = serverGatePlan(rows, [3], ["w5"]);
    expect(plan.recipients).toEqual([
      { tgId: 1, withdrawalIds: ["w1", "w2"] },
      { tgId: 5, withdrawalIds: ["w6"] },
    ]);
    expect(plan.totalUsers).toBe(3);
    expect(plan.unnotifiedWithdrawals).toBe(3);
    expect(plan.remaining).toBe(0);
    expect(plan.done).toBe(true);
  });

  it("batch cap leaves the rest for the next tick; memo is per withdrawal", () => {
    const rows = [row("w1", 1), row("w2", 2), row("w3", 3)];
    const plan = serverGatePlan(rows, [], [], 2);
    expect(plan.recipients.map((r) => r.tgId)).toEqual([1, 2]);
    expect(plan.remaining).toBe(1);
    expect(plan.done).toBe(false);
    expect(serverGateMemo("w1")).toBe("server-gate-notice-2026-12-20:w1");
    expect(serverGateMemo("w1")).not.toBe(serverGateMemo("w2"));
  });

  it("nobody fee-paid pending -> done, no recipients", () => {
    const plan = serverGatePlan([], [], []);
    expect(plan.recipients).toEqual([]);
    expect(plan.done).toBe(true);
  });
});
