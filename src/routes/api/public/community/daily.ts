// Keyed daily community poster: one of the 30 factory posts per UTC day.
//   POST /api/public/community/daily   header: x-retry-key: PAYOUT_RETRY_KEY
// Deduped by memo community-daily:<slug>:<yyyy-mm-dd> in hor_profit_ledger.
import { createFileRoute } from "@tanstack/react-router";
import { communityPostForDay } from "@/factory/community-posts";
import { getAppConfig } from "@/factory/runtime";
import { tgButton, plainButton } from "@/lib/tg-buttons";

function dayNumber(startIso: string, now = new Date()): number {
  const start = Date.parse(startIso);
  if (!Number.isFinite(start)) return 1;
  const days = Math.floor((now.getTime() - start) / 86_400_000);
  return (Math.max(0, days) % 30) + 1;
}

export const Route = createFileRoute("/api/public/community/daily")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const envKey = process.env["PAYOUT_RETRY_KEY"];
        const given = request.headers.get("x-retry-key") ?? "";
        if (!envKey || given.length !== envKey.length || given !== envKey)
          return new Response("Unauthorized", { status: 401 });
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token)
          return Response.json(
            { ok: false, error: "ZRO_BOT_TOKEN secret missing" },
            { status: 500 },
          );
        const app = getAppConfig();
        const start = process.env["COMMUNITY_START_DATE"] ?? new Date().toISOString().slice(0, 10);
        const day = dayNumber(`${start}T00:00:00.000Z`);
        const post = communityPostForDay(day, app);
        const stamp = new Date().toISOString().slice(0, 10);
        const memo = `community-daily:${app.slug}:${stamp}`;
        const { supabaseAdmin } = await import("@/integrations/supabase/hor-admin.server");
        const { data: already } = await supabaseAdmin
          .from("hor_profit_ledger")
          .select("id")
          .eq("memo", memo)
          .maybeSingle();
        if (already) return Response.json({ ok: true, already: true, day, memo });
        const origin = new URL(request.url).origin;
        const photo = `${origin}${app.iconPath.endsWith(".svg") ? app.iconPath.replace(/\.svg$/, ".png") : app.iconPath}`;
        const button = tgButton("[Open App #p]", { url: post.buttonUrl });
        const send = async (markup: unknown) => {
          const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: app.communityChat,
              photo,
              caption: post.captionHtml,
              parse_mode: "HTML",
              reply_markup: markup,
            }),
            signal: AbortSignal.timeout(15_000),
          });
          const j = (await r.json().catch(() => ({}))) as {
            ok?: boolean;
            result?: { message_id?: number };
            description?: string;
          };
          return {
            ok: r.ok && !!j.ok,
            messageId: j.result?.message_id ?? null,
            error: j.description ?? null,
          };
        };
        let sent = await send({ inline_keyboard: [[button]] });
        if (!sent.ok) sent = await send({ inline_keyboard: [[plainButton(button)]] });
        if (!sent.ok) return Response.json({ ok: false, day, error: sent.error }, { status: 502 });
        await supabaseAdmin
          .from("hor_profit_ledger")
          .upsert([{ source: "community_daily", amount_gram: 0, tg_id: null, memo }], {
            onConflict: "memo",
            ignoreDuplicates: true,
          });
        return Response.json({ ok: true, day, messageId: sent.messageId, memo });
      },
    },
  },
});
