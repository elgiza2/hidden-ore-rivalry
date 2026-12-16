// Keyed community post of the limited BOOST server offer to @oraien with the
// clean offer image (public/boost-offer.jpg), spaced caption, green button.
//   POST /api/public/offer/boost-community   header: x-retry-key: PAYOUT_RETRY_KEY
// The image is uploaded to Telegram as multipart form data instead of a URL:
// Telegram's URL fetcher failed with "failed to get HTTP URL content" right
// after publish (CDN propagation), even though the file was live
// (200, image/jpeg, 79KB). Uploading the bytes removes that dependency.
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import { BOOST_BUTTON, BOOST_TEXT, BOOST_URL, offerKeyOk } from "@/lib/offer";

export const Route = createFileRoute("/api/public/offer/boost-community")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });
        const origin = new URL(request.url).origin;
        const imageUrl = `${origin}/boost-offer.jpg?v=${Date.now()}`;

        // Fetch the image ourselves (cache-busted) and upload the bytes.
        let photo: Blob | null = null;
        let imageError: string | null = null;
        try {
          const ir = await fetch(imageUrl, { signal: AbortSignal.timeout(15_000) });
          const type = ir.headers.get("content-type") ?? "";
          if (!ir.ok) imageError = `image fetch HTTP ${ir.status}`;
          else if (!type.startsWith("image/")) imageError = `image content-type ${type || "missing"}`;
          else {
            const buf = await ir.arrayBuffer();
            if (buf.byteLength === 0) imageError = "image empty";
            else if (buf.byteLength > 10 * 1024 * 1024) imageError = "image over Telegram 10MB photo limit";
            else photo = new Blob([buf], { type });
          }
        } catch (e) {
          imageError = e instanceof Error ? e.message : "image fetch failed";
        }

        const button = tgButton(BOOST_BUTTON, { url: BOOST_URL });
        const send = async (markup: unknown) => {
          let r: Response;
          if (photo) {
            const form = new FormData();
            form.set("chat_id", "@oraien");
            form.set("photo", photo, "boost-offer.jpg");
            form.set("caption", BOOST_TEXT);
            form.set("parse_mode", "HTML");
            form.set("reply_markup", JSON.stringify(markup));
            r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: "POST", body: form, signal: AbortSignal.timeout(30_000),
            });
          } else {
            // Last resort: cache-busted URL for Telegram to fetch.
            r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: "@oraien", photo: imageUrl,
                caption: BOOST_TEXT, parse_mode: "HTML", reply_markup: markup,
              }),
              signal: AbortSignal.timeout(15_000),
            });
          }
          const j = (await r.json().catch(() => ({}))) as any;
          return { ok: r.ok && !!j.ok, messageId: j.result?.message_id ?? null, error: j.description ?? null };
        };
        let r = await send({ inline_keyboard: [[button]] });
        if (!r.ok) r = await send({ inline_keyboard: [[plainButton(button)]] });
        return Response.json({
          ok: r.ok, channel: "@oraien", messageId: r.messageId, error: r.error,
          upload: photo ? "multipart" : "url-fallback", imageError,
        });
      },
    },
  },
});
