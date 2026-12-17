// Keyed payout retry: drains up to 10 oldest pending GRAM withdrawals
// UNDER 0.1 GRAM (Hamza 2026-12-17: «اي دفعه تحت 0.1 تتقبل وتتبعت»),
// sequentially through the normal gates, and returns the exact result of
// each, so we can trigger + verify real payouts ourselves after publish
// (Hamza 2026-12-15: «جرب تسحب الاول واتأكد بنفسك»).
// Rows >= 0.1 are NEVER touched here — no owner override; they stay
// pending until the owner approves/rejects them in Telegram. (Previously
// this tried only the single oldest pending row, so one >=0.1 owner_hold
// row blocked every newer <0.1 row behind it.)
//   POST /api/public/payout/retry   header: x-retry-key: sha256("hor-payout-retry:" + ZRO_BOT_TOKEN)
//   …or x-retry-key equal to the PAYOUT_RETRY_KEY secret, when that is set.
import { createFileRoute } from "@tanstack/react-router";

async function retryKey(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`hor-payout-retry:${token}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const Route = createFileRoute("/api/public/payout/retry")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env["ZRO_BOT_TOKEN"];
        const envKey = process.env["PAYOUT_RETRY_KEY"];
        if (!token && !envKey) return new Response("not configured", { status: 500 });
        const given = request.headers.get("x-retry-key") ?? "";
        const ok =
          (!!envKey && given.length === envKey.length && given === envKey) ||
          (!!token && given === (await retryKey(token)));
        if (!ok) {
          return new Response("Unauthorized", { status: 401 });
        }
        // Everything after auth returns JSON — never an HTML 500. One bad
        // row is isolated per-row by drainPayoutRows; only infra failures
        // before the drain (db/import/query) land in this catch, as JSON.
        try {
          const { db, recoverStuckPayout, tryAutoPayout } = await import("@/lib/zro.functions");
          const { OWNER_APPROVAL_THRESHOLD_GRAM, isAutoSendWithdrawal } =
            await import("@/lib/hor-economy");
          const { drainPayoutRows } = await import("@/lib/payout-retry-drain");
          const sb = await db();
          // Recover stuck processing rows first so pending rows can send.
          // Per-row catch: one stuck row must not block the drain.
          try {
            const { data: stuck } = await (sb.from("hor_withdrawals") as any)
              .select("id,payout_error,created_at").eq("coin", "gram").eq("status", "processing").limit(10);
            for (const w of stuck ?? []) {
              try { await recoverStuckPayout(sb, w); }
              catch (e) { console.error("recover stuck payout failed", w.id, e); }
            }
          } catch (e) { console.error("stuck payout scan failed", e); }
          // Oldest <0.1 pending rows only; >=0.1 owner_hold rows are skipped
          // in the query itself so they can never block the drain.
          const { data: rows, error: rowsError } = await (sb.from("hor_withdrawals") as any)
            .select("id,tg_id,amount,address,review_verdict,risk_score")
            .eq("coin", "gram").eq("status", "pending")
            .lt("amount", OWNER_APPROVAL_THRESHOLD_GRAM)
            .order("created_at").limit(10);
          if (rowsError) throw new Error(`pending query failed: ${rowsError.message}`);
          const { results, paidCount, stoppedUnderfunded } = await drainPayoutRows(rows ?? [], {
            isAutoSend: isAutoSendWithdrawal,
            tryPayout: (w: any) => tryAutoPayout(sb, w),
            fetchAfter: async (w: any) => {
              const { data: after } = await (sb.from("hor_withdrawals") as any)
                .select("id,amount,status,tx_hash,payout_error").eq("id", w.id).maybeSingle();
              return after ?? null;
            },
          });
          let remainingPending: number | null = null;
          try {
            const { count } = await (sb.from("hor_withdrawals") as any)
              .select("id", { count: "exact", head: true })
              .eq("coin", "gram").eq("status", "pending");
            remainingPending = count ?? null;
          } catch (e) { console.error("remaining pending count failed", e); }
          return Response.json({
            ok: true,
            paid: paidCount,
            paidCount,
            attempted: results.length,
            stoppedUnderfunded,
            remainingPending,
            results,
            ...(results.length === 0 ? { note: "no pending withdrawals under 0.1 GRAM" } : {}),
            ...(stoppedUnderfunded ? { note: "stopped: payout wallet underfunded; top up and retry" } : {}),
          });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.error("payout retry failed", msg);
          return Response.json({ ok: false, error: msg, paid: 0, paidCount: 0, attempted: 0, results: [] }, { status: 500 });
        }
      },
    },
  },
});
