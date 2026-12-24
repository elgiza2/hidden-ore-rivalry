// Keyed broadcast of the limited BOOST server offer to every hor_users member.
//   POST /api/public/offer/boost-broadcast   header: x-retry-key: PAYOUT_RETRY_KEY
import { createFileRoute } from "@tanstack/react-router";
import { tgButton } from "@/lib/tg-buttons";
import { broadcastSend } from "@/lib/broadcast-send";
import { BOOST_BUTTON, BOOST_TEXT, BOOST_URL, offerKeyOk } from "@/lib/offer";

export const Route = createFileRoute("/api/public/offer/boost-broadcast")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });
        const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
        const { data: users, error } = await (supabaseAdmin as any).from("hor_users").select("tg_id");
        if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
        const button = tgButton(BOOST_BUTTON, { url: BOOST_URL });
        const { sent, failed } = await broadcastSend(token, (users ?? []).map((u: any) => Number(u.tg_id)).filter(Boolean), BOOST_TEXT, button);
        return Response.json({ ok: true, total: users?.length ?? 0, sent, failed });
      },
    },
  },
});
