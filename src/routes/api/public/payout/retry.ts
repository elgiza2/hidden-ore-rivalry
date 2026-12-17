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
        const { db, recoverStuckPayout, tryAutoPayout } = await import("@/lib/zro.functions");
        const { OWNER_APPROVAL_THRESHOLD_GRAM, isAutoSendWithdrawal } =
          await import("@/lib/hor-economy");
        const sb = await db();
        // Recover stuck processing rows first so pending rows can send.
        const { data: stuck } = await (sb.from("hor_withdrawals") as any)
          .select("id,payout_error,created_at").eq("coin", "gram").eq("status", "processing").limit(10);
        for (const w of stuck ?? []) await recoverStuckPayout(sb, w);
        // Oldest <0.1 pending rows only; >=0.1 owner_hold rows are skipped
        // in the query itself so they can never block the drain.
        const { data: rows } = await (sb.from("hor_withdrawals") as any)
          .select("id,tg_id,amount,address,review_verdict,risk_score")
          .eq("coin", "gram").eq("status", "pending")
          .lt("amount", OWNER_APPROVAL_THRESHOLD_GRAM)
          .order("created_at").limit(10);
        const results = [];
        let paidCount = 0;
        for (const [i, w] of (rows ?? []).entries()) {
          // Belt-and-braces: never send a row that is not auto-send (<0.1,
          // positive), whatever the DB filter returned.
          if (!isAutoSendWithdrawal(Number(w.amount))) continue;
          // Sequential queue (lock in attemptAutoPayout); tiny spacing only.
          if (i > 0) await new Promise((r) => setTimeout(r, 500));
          const result = await tryAutoPayout(sb, w);
          if (result.paid) paidCount++;
          const { data: after } = await (sb.from("hor_withdrawals") as any)
            .select("id,amount,status,tx_hash,payout_error").eq("id", w.id).maybeSingle();
          results.push({
            id: w.id, amount: Number(w.amount), paid: result.paid,
            skipped: result.skipped ?? null,
            status: after?.status ?? null, tx_hash: after?.tx_hash ?? null,
            payout_error: after?.payout_error ?? null,
          });
        }
        const { count: remainingPending } = await (sb.from("hor_withdrawals") as any)
          .select("id", { count: "exact", head: true })
          .eq("coin", "gram").eq("status", "pending");
        return Response.json({
          ok: true,
          paid: paidCount,
          paidCount,
          attempted: results.length,
          remainingPending: remainingPending ?? null,
          results,
          ...(results.length === 0 ? { note: "no pending withdrawals under 0.1 GRAM" } : {}),
        });
      },
    },
  },
});
