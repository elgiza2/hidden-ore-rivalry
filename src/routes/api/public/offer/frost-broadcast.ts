// Keyed one-time Frost video broadcast (frost-video-2026-12-22) to
// boo_users members, in chunks
// (same pattern as contest-broadcast; the owner can also use the /101
// button instead of this endpoint):
//   POST /api/public/offer/frost-broadcast   header: x-retry-key: PAYOUT_RETRY_KEY
//   offset/limit via query string or JSON body (default limit 150).
//   Walk offset=nextOffset until done=true. Users ordered by tg_id asc.
// Idempotent: per-user dedupe markers (frost-broadcast.server.ts) mean
// re-walking any chunk, or running this after the /101 button, never
// sends to the same user twice.
import { createFileRoute } from "@tanstack/react-router";
import { offerKeyOk, parseBroadcastChunk } from "@/lib/offer";
import { sendFrostBroadcastChunk } from "@/lib/frost-broadcast.server";

export const Route = createFileRoute("/api/public/offer/frost-broadcast")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const url = new URL(request.url);
        const body = await request.json().catch(() => null);
        const { offset, limit } = parseBroadcastChunk(url.searchParams, body);
        try {
          const r = await sendFrostBroadcastChunk(offset, limit);
          return Response.json({ ok: true, ...r });
        } catch (e) {
          return Response.json(
            { ok: false, error: e instanceof Error ? e.message : "frost broadcast failed" },
            { status: 500 },
          );
        }
      },
    },
  },
});
