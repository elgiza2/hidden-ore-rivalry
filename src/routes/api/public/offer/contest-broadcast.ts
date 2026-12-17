// Keyed broadcast of the paid contest to hor_users members, in chunks:
// looping all users in one request outlives proxy timeouts (~30s) and gets
// canceled mid-send, so each call sends one slice and returns nextOffset.
//   POST /api/public/offer/contest-broadcast   header: x-retry-key: PAYOUT_RETRY_KEY
//   offset/limit via query string or JSON body (default limit 150).
//   Walk offset=nextOffset until done=true. Users ordered by tg_id asc.
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import {
  CONTEST_BUTTON,
  CONTEST_TEXT,
  CONTEST_URL,
  broadcastChunkMeta,
  offerKeyOk,
  parseBroadcastChunk,
} from "@/lib/offer";

export const Route = createFileRoute("/api/public/offer/contest-broadcast")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });
        const url = new URL(request.url);
        const body = await request.json().catch(() => null);
        const { offset, limit } = parseBroadcastChunk(url.searchParams, body);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: users, count, error } = await (supabaseAdmin as any)
          .from("hor_users")
          .select("tg_id", { count: "exact" })
          .order("tg_id", { ascending: true })
          .range(offset, offset + limit - 1);
        if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
        const slice = users ?? [];
        const total = count ?? slice.length;
        const button = tgButton(CONTEST_BUTTON, { url: CONTEST_URL });
        let sent = 0, failed = 0;
        for (const u of slice) {
          const send = async (markup: unknown) => {
            const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chat_id: u.tg_id, text: CONTEST_TEXT, parse_mode: "HTML", reply_markup: markup }),
              signal: AbortSignal.timeout(15_000),
            }).catch(() => null);
            const j = (await r?.json().catch(() => ({}))) as any;
            return !!(r?.ok && j?.ok);
          };
          let ok = await send({ inline_keyboard: [[button]] });
          if (!ok) ok = await send({ inline_keyboard: [[plainButton(button)]] });
          if (ok) sent++; else failed++;
          await new Promise((res) => setTimeout(res, 60));
        }
        const { nextOffset, done } = broadcastChunkMeta(total, offset, slice.length);
        return Response.json({ ok: true, total, offset, limit, sent, failed, nextOffset, done });
      },
    },
  },
});
