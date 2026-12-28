/** Admin /101 profit accounting, everything converted to GRAM. No ads. */
export const COIN_PER_GRAM = 1;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
export type PayRow = { kind: string; amount: number; created_at: string };
export type OutRow = { amount: number; status: string };
export type LedgerRow = { source: string; amount_gram: number };
export function profitSummary(pays: PayRow[], outs: OutRow[], ledger: LedgerRow[], dayIso: string) {
  const g = (coin: number) => coin / COIN_PER_GRAM;
  const pos = pays.filter((p) => Number(p.amount) > 0);
  const sumKind = (k: string) => r6(g(pos.filter((p) => p.kind === k).reduce((a, p) => a + Number(p.amount), 0)));
  const paymentsInGram = r6(g(pos.reduce((a, p) => a + Number(p.amount), 0)));
  const paymentsIn24Gram = r6(g(pos.filter((p) => p.created_at >= dayIso).reduce((a, p) => a + Number(p.amount), 0)));
  const byKind: Record<string, number> = {};
  for (const p of pos) byKind[p.kind] = r6((byKind[p.kind] ?? 0) + g(Number(p.amount)));
  const outSum = (st: string[]) => r6(g(outs.filter((w) => st.includes(w.status)).reduce((a, w) => a + Number(w.amount), 0)));
  const payoutPaidGram = outSum(["paid"]);
  const payoutPendingGram = outSum(["pending", "processing"]);
  const feesGram = r6(g(ledger.filter((l) => l.source === "payout_fee").reduce((a, l) => a + Number(l.amount_gram), 0)));
  const netGram = r6(paymentsInGram - payoutPaidGram - feesGram);
  return {
    rate: COIN_PER_GRAM, paymentsInGram, paymentsIn24Gram, byKind,
    verifyFeesGram: sumKind("V"), contestEntriesGram: sumKind("C"),
    contestEntrants: pos.filter((p) => p.kind === "C").length,
    payoutPaidGram, payoutPendingGram, feesGram, netGram,
  };
}
