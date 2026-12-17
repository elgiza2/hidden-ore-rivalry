import { describe, expect, it } from "vitest";
import { drainPayoutRows, isUnderfundedPayoutError } from "./payout-retry-drain";
import { isAutoSendWithdrawal } from "./hor-economy";

const rows = [
  { id: "a", amount: 0.01 },
  { id: "b", amount: 0.02 },
  { id: "c", amount: 0.03 },
];
const after = async () => ({ status: "pending", tx_hash: null, payout_error: null });

describe("payout retry drain", () => {
  it("one throwing row never stops the drain; error is per-row", async () => {
    const out = await drainPayoutRows(rows, {
      isAutoSend: isAutoSendWithdrawal, spacingMs: 0, fetchAfter: after,
      tryPayout: async (w) => {
        if (w.id === "a") throw new Error("fetch failed");
        return { paid: true };
      },
    });
    expect(out.paidCount).toBe(2);
    expect(out.results).toHaveLength(3);
    expect(out.results[0]).toMatchObject({ id: "a", paid: false, error: "fetch failed" });
    expect(out.results[1]).toMatchObject({ id: "b", paid: true, error: null });
    expect(out.stoppedUnderfunded).toBe(false);
  });

  it("stops after an underfunded wallet instead of grinding every row", async () => {
    const tried: string[] = [];
    const out = await drainPayoutRows(rows, {
      isAutoSend: isAutoSendWithdrawal, spacingMs: 0,
      fetchAfter: async () => ({
        status: "pending", tx_hash: null,
        payout_error: "payout wallet underfunded (bip39-12): v5 = 0.01 GRAM; needs 0.01 + fees",
      }),
      tryPayout: async (w) => { tried.push(w.id); return { paid: false }; },
    });
    expect(tried).toEqual(["a"]);
    expect(out.stoppedUnderfunded).toBe(true);
    expect(out.results).toHaveLength(1);
  });

  it("never touches >=0.09 rows (exact 0.09 and old-rule 0.099 included)", async () => {
    const tried: string[] = [];
    const out = await drainPayoutRows(
      [{ id: "exact", amount: 0.09 }, { id: "big", amount: 0.099 }, { id: "small", amount: 0.089999 }],
      {
        isAutoSend: isAutoSendWithdrawal, spacingMs: 0, fetchAfter: after,
        tryPayout: async (w) => { tried.push(w.id); return { paid: true }; },
      },
    );
    expect(tried).toEqual(["small"]);
    expect(out.results).toHaveLength(1);
  });

  it("status-check failure is reported, not thrown", async () => {
    const out = await drainPayoutRows([rows[0]!], {
      isAutoSend: isAutoSendWithdrawal, spacingMs: 0,
      tryPayout: async () => ({ paid: true }),
      fetchAfter: async () => { throw new Error("db down"); },
    });
    expect(out.results[0]).toMatchObject({ paid: true, status: null });
    expect(out.results[0]!.error).toContain("db down");
  });

  it("underfunded matcher", () => {
    expect(isUnderfundedPayoutError("payout wallet underfunded (bip39-12)")).toBe(true);
    expect(isUnderfundedPayoutError("insufficient balance")).toBe(true);
    expect(isUnderfundedPayoutError("429 rate limited")).toBe(false);
    expect(isUnderfundedPayoutError(null)).toBe(false);
  });
});
