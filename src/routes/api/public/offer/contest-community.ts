// Keyed contest poster post to BOTH Bo channels (@oraien community and
// @bogramio withdrawals) via bot sendPhoto, with a Join contest button.
//   POST /api/public/offer/contest-community   header: x-retry-key: PAYOUT_RETRY_KEY
// Photo source is ${origin}/contest-1000.jpg (public/contest-1000.jpg). The
// bytes are fetched and uploaded as multipart (Telegram's URL fetcher failed
// right after publish for boost-offer.jpg); URL send is the fallback.
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import { offerKeyOk } from "@/lib/offer";

const CHANNELS = ["@oraien", "@bogramio"] as const;
const CAPTION = [
  "WIN UP TO 1,000 GRAM",
  "",
  "Our paid contest is live. Entry is 0.5 GRAM, the prize pool grows with every entry, and the top 10 win.",
  "",
  "Ends December 24 at 09:00 Cairo time.",
  "",
  "اكسب لحد 1,000 GRAM — الدخول 0.5 GRAM وأول 10 يكسبوا.",
].join("\n");
const BUTTON_URL = "https://t.me/Ceyominibot?startapp=contests";

type ChannelResult = { channel: string; ok: boolean; messageId: number | null; error: string | null };

export const Route = createFileRoute("/api/public/offer/contest-community")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });
        const origin = new URL(request.url).origin;
        const imageUrl = `${origin}/contest-1000.jpg`;

        // Fetch the poster ourselves and upload the bytes.
        let photo: Blob | null = null;
        let imageError: string | null = null;
        try {
          const ir = await fetch(`${imageUrl}?v=${Date.now()}`, { signal: AbortSignal.timeout(15_000) });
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

        const button = tgButton("[Join contest #g]", { url: BUTTON_URL });
        const send = async (channel: string, markup: unknown) => {
          let r: Response;
          if (photo) {
            const form = new FormData();
            form.set("chat_id", channel);
            form.set("photo", photo, "contest-1000.jpg");
            form.set("caption", CAPTION);
            form.set("reply_markup", JSON.stringify(markup));
            r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: "POST", body: form, signal: AbortSignal.timeout(30_000),
            });
          } else {
            r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: channel, photo: imageUrl,
                caption: CAPTION, reply_markup: markup,
              }),
              signal: AbortSignal.timeout(15_000),
            });
          }
          const j = (await r.json().catch(() => ({}))) as any;
          return { ok: r.ok && !!j.ok, messageId: j.result?.message_id ?? null, error: j.description ?? null };
        };

        const results: ChannelResult[] = [];
        for (const channel of CHANNELS) {
          try {
            let r = await send(channel, { inline_keyboard: [[button]] });
            if (!r.ok) r = await send(channel, { inline_keyboard: [[plainButton(button)]] });
            results.push({ channel, ok: r.ok, messageId: r.messageId, error: r.error });
          } catch (e) {
            results.push({
              channel, ok: false, messageId: null,
              error: e instanceof Error ? e.message : "sendPhoto failed",
            });
          }
        }
        return Response.json({
          ok: results.every((r) => r.ok),
          results,
          upload: photo ? "multipart" : "url-fallback",
          imageError,
        });
      },
    },
  },
});
