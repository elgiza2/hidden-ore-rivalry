// Keyed payout retry: drains up to 10 oldest pending GRAM withdrawals
// of 0.05 GRAM OR LESS (Hamza 2026-12-19: they must not queue/hold for
// caps/fraud/pool/global — legacy frozen/held rows included), and
// returns the exact result of
// each, so we can trigger + verify real payouts ourselves after publish
// (Hamza 2026-12-15: «جرب تسحب الاول واتأكد بنفسك»). The bot health GET
// runs the same drain (drainAutoSendWithdrawals) as the post-publish
// trigger; this keyed endpoint is the explicit/manual equivalent.
// Rows > 0.05 are NEVER touched here — no owner override; they stay
// pending for owner/admin review (Telegram approve/reject or /101).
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
        // row is isolated per-row by the drain; only infra failures
        // before the drain (db/import/query) land in this catch, as JSON.
        try {
          const { db, drainAutoSendWithdrawals } = await import("@/lib/zro.functions");
          const sb = await db();
          const drain = await drainAutoSendWithdrawals(sb, 10);
          return Response.json({
            ok: true,
            paid: drain.paidCount,
            paidCount: drain.paidCount,
            attempted: drain.attempted,
            stoppedUnderfunded: drain.stoppedUnderfunded,
            thresholdGram: drain.thresholdGram,
            remainingAutoSendPending: drain.remainingAutoSendPending,
            remainingPending: drain.remainingPending,
            results: drain.results,
            ...(drain.results.length === 0 ? { note: "no pending withdrawals of 0.05 GRAM or less" } : {}),
            ...(drain.stoppedUnderfunded ? { note: "stopped: payout wallet underfunded; top up and retry" } : {}),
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
