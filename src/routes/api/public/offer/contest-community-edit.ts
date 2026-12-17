// Keyed edit of the already-posted contest poster captions to the
// English-only caption (Hamza 2026-12-17: remove the Arabic text).
//   POST /api/public/offer/contest-community-edit
//   header: x-retry-key: PAYOUT_RETRY_KEY
// Edits @oraien messageId 546 and @bogramio messageId 101 via bot
// editMessageCaption, keeping the Join contest button. Idempotent: a
// "message is not modified" reply counts as ok.
import { createFileRoute } from "@tanstack/react-router";
import { plainButton, tgButton } from "@/lib/tg-buttons";
import { CONTEST_CAPTION, CONTEST_URL, offerKeyOk } from "@/lib/offer";

const TARGETS = [
  { channel: "@oraien", messageId: 546 },
  { channel: "@bogramio", messageId: 101 },
] as const;

type EditResult = { channel: string; messageId: number; ok: boolean; error: string | null };

export const Route = createFileRoute("/api/public/offer/contest-community-edit")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!offerKeyOk(request)) return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return Response.json({ ok: false, error: "ZRO_BOT_TOKEN secret missing" }, { status: 500 });

        const button = tgButton("[Join contest #g]", { url: CONTEST_URL });
        const edit = async (channel: string, messageId: number, markup: unknown) => {
          const r = await fetch(`https://api.telegram.org/bot${token}/editMessageCaption`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: channel,
              message_id: messageId,
              caption: CONTEST_CAPTION,
              reply_markup: markup,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          const j = (await r.json().catch(() => ({}))) as any;
          const error: string | null = j.description ?? null;
          const notModified = !!error && /message is not modified/i.test(error);
          return { ok: (r.ok && !!j.ok) || notModified, error: notModified ? null : error };
        };

        const results: EditResult[] = [];
        for (const t of TARGETS) {
          try {
            let r = await edit(t.channel, t.messageId, { inline_keyboard: [[button]] });
            if (!r.ok) r = await edit(t.channel, t.messageId, { inline_keyboard: [[plainButton(button)]] });
            results.push({ channel: t.channel, messageId: t.messageId, ok: r.ok, error: r.error });
          } catch (e) {
            results.push({
              channel: t.channel,
              messageId: t.messageId,
              ok: false,
              error: e instanceof Error ? e.message : "editMessageCaption failed",
            });
          }
        }
        return Response.json({ ok: results.every((r) => r.ok), results });
      },
    },
  },
});
