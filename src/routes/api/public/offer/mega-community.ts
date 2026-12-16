// Keyed community post of the limited MEGA server offer to @oraien with the
// clean offer image (public/mega-offer.jpg), spaced caption, green button.
//   POST /api/public/offer/mega-community   header: x-retry-key: PAYOUT_RETRY_KEY
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import { MEGA_BUTTON, MEGA_TEXT, MEGA_URL, offerKeyOk } from "@/lib/offer";

export const Route = createFileRoute("/api/public/offer/mega-community")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });
        const origin = new URL(request.url).origin;
        const button = tgButton(MEGA_BUTTON, { url: MEGA_URL });
        const send = async (markup: unknown) => {
          const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: "@oraien", photo: `${origin}/mega-offer.jpg`,
              caption: MEGA_TEXT, parse_mode: "HTML", reply_markup: markup,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          const j = (await r.json().catch(() => ({}))) as any;
          return { ok: r.ok && !!j.ok, messageId: j.result?.message_id ?? null, error: j.description ?? null };
        };
        let r = await send({ inline_keyboard: [[button]] });
        if (!r.ok) r = await send({ inline_keyboard: [[plainButton(button)]] });
        return Response.json({ ok: r.ok, channel: "@oraien", messageId: r.messageId, error: r.error });
      },
    },
  },
});
