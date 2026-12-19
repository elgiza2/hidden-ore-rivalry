// Pure drain loop for the keyed payout-retry endpoint. One bad row must
// never 500 the whole request (2026-12-17: after 5 small payouts sent,
// a further retry returned 500 HTML and paid nothing): each row is
// isolated in try/catch, its error is reported in the JSON results, and
// the drain continues to the next row — except when the payout wallet is
// underfunded, where every further send would grind providers and fail
// the same way, so we stop and say why.

export type DrainRow = { id: string; amount: number | string };
export type DrainAfter = {
  status?: string | null;
  tx_hash?: string | null;
  payout_error?: string | null;
} | null;
export type DrainResult = {
  id: string;
  amount: number;
  paid: boolean;
  skipped: string | null;
  error: string | null;
  status: string | null;
  tx_hash: string | null;
  payout_error: string | null;
};

/** True when a payout failure means the wallet cannot cover sends
 *  (payout.server throws "payout wallet underfunded (...); needs X + fees"). */
export function isUnderfundedPayoutError(text: string | null | undefined): boolean {
  return !!text && /underfunded|insufficient[^.]*balance|balance[^.]*insufficient|not enough (gram|ton|funds)/i.test(text);
}

export async function drainPayoutRows<R extends DrainRow>(
  rows: R[],
  opts: {
    isAutoSend: (amount: number) => boolean;
    tryPayout: (row: R) => Promise<{ paid: boolean; skipped?: string }>;
    fetchAfter: (row: R) => Promise<DrainAfter>;
    spacingMs?: number;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<{ results: DrainResult[]; paidCount: number; stoppedUnderfunded: boolean }> {
  const results: DrainResult[] = [];
  let paidCount = 0;
  let stoppedUnderfunded = false;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (const w of rows) {
    const amount = Number(w.amount);
    // Never touch a row that is not auto-send (<=0.05 GRAM, positive);
    // >0.05 rows are review-only. Legacy frozen/held <=0.05 rows DO drain.
    if (!opts.isAutoSend(amount)) continue;
    if (results.length > 0 && (opts.spacingMs ?? 500) > 0) {
      try { await sleep(opts.spacingMs ?? 500); } catch { /* spacing only */ }
    }
    let paid = false;
    let skipped: string | null = null;
    let error: string | null = null;
    try {
      const result = await opts.tryPayout(w);
      paid = !!result.paid;
      skipped = result.skipped ?? null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    let after: DrainAfter = null;
    try {
      after = await opts.fetchAfter(w);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      error = error ? `${error}; status check failed: ${msg}` : `status check failed: ${msg}`;
    }
    if (paid) paidCount++;
    results.push({
      id: w.id, amount, paid, skipped, error,
      status: after?.status ?? null,
      tx_hash: after?.tx_hash ?? null,
      payout_error: after?.payout_error ?? null,
    });
    if (!paid && (isUnderfundedPayoutError(error) || isUnderfundedPayoutError(skipped) || isUnderfundedPayoutError(after?.payout_error))) {
      stoppedUnderfunded = true;
      break;
    }
  }
  return { results, paidCount, stoppedUnderfunded };
}
