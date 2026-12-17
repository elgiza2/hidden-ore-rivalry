// Telegram webhook for @Ceyominibot: answers /start with the Bo welcome and records invites.
import { APP_NAME, APP_VERSION } from "@/lib/zro-brand";
import { plainButton, tgButton, type TgButton } from "@/lib/tg-buttons";
import { INVITE_REWARD_GRAM, round } from "@/lib/hor-economy";

/** Owner tg_ids get an extra admin button in /start (mirrors OWNER_TG_IDS). */
const OWNER_TG_IDS = [6657246146];
import { createFileRoute } from "@tanstack/react-router";

const SITE = "https://hidden-ore-rivalry.lovable.app";
const APP_URL = SITE;
const E = { gem: "5449699825106829662", rocket: "5451622273943358160", wallet: "5449659783126730639", star: "5429523378715254219" };
const em = (id: string, fb: string) => `<tg-emoji emoji-id="${id}">${fb}</tg-emoji>`;

async function webhookSecret(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`zro-webhook:${token}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// English only: there is no in-bot language selector, so the welcome/buttons
// never switch to Arabic (or ru/fa) from the Telegram language_code.
const COPY = { hi: "Welcome", you: "friend", l1: "Mine real GRAM with mining servers", l2: "Two contests every two weeks, up to 10,000 GRAM", l3: "Claim your mined GRAM and withdraw to your wallet", play: "Mine now", invite: "Invite friends", community: "Community", withdrawals: "Withdrawals", admin: "Admin panel" };

function welcome(name: string, fancy: boolean, tg: number) {
  const c = COPY;
  const e = (k: keyof typeof E, fb: string) => (fancy ? em(E[k], fb) : fb);
  const text =
    `${e("gem", "💎")} <b>${c.hi} ${name || c.you} — ${APP_NAME}</b>\n\n` +
    `<b>${c.l1}</b> ${e("rocket", "🚀")}\n\n` +
    `${e("star", "⭐️")} <b>${c.l2}</b>\n` +
    `${e("wallet", "👛")} <b>${c.l3}</b>\n\n` +
    `<b>Community:</b> <a href="https://t.me/oraien">@oraien</a>\n` +
    `<b>Withdrawals:</b> <a href="https://t.me/bogramio">@bogramio</a>`;
  const share = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/Ceyominibot?startapp=ref_${tg}`)}`;
  const defs: TgButton[][] = [
    [tgButton(`[${c.play} #g]`, { web_app: { url: APP_URL } }, E.rocket)],
    [tgButton(`[${c.invite} #p]`, { url: share }, E.gem)],
    [tgButton(`[${c.community} #p]`, { url: "https://t.me/oraien" }, E.star), tgButton(`[${c.withdrawals} #g]`, { url: "https://t.me/bogramio" }, E.wallet)],
  ];
  if (OWNER_TG_IDS.includes(tg)) defs.push([tgButton(`[${c.admin} #p]`, { web_app: { url: `${SITE}/101` } }, E.star)]);
  const rows = fancy ? defs : defs.map((row) => row.map(plainButton));
  const reply_markup = { inline_keyboard: rows };
  return { text, reply_markup };
}

const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

export const Route = createFileRoute("/api/public/zro/bot")({
  server: {
    handlers: {
      // Deploy health check: confirms the live build + that secrets exist (never values).
      GET: async () => {
        let payout: unknown = null;
        if (process.env["PAYOUT_WALLET_MNEMONIC"]) {
          try {
            const { payoutWalletInfo } = await import("@/lib/payout.server");
            payout = await payoutWalletInfo();
          } catch (e) {
            payout = { error: e instanceof Error ? e.message : String(e) };
          }
        }
        let pendingWithdrawals: number | null = null;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { count } = await (supabaseAdmin.from("hor_withdrawals") as any)
            .select("id", { count: "exact", head: true }).eq("coin", "gram").eq("status", "pending");
          pendingWithdrawals = count ?? null;
        } catch { /* diagnostic only */ }
        let channel: unknown = null;
        try {
          const { withdrawalsChannelHealth } = await import("@/lib/withdrawal-channel.server");
          channel = await withdrawalsChannelHealth();
        } catch (e) { channel = { ok: false, error: e instanceof Error ? e.message : String(e) }; }
        return Response.json({
          ok: true, app: APP_NAME, version: APP_VERSION,
          botToken: !!process.env["ZRO_BOT_TOKEN"], payoutWallet: !!process.env["PAYOUT_WALLET_MNEMONIC"],
          pendingWithdrawals, payout, channel,
        });
      },
      POST: async ({ request }) => {
        const token = process.env["ZRO_BOT_TOKEN"];
        if (!token) return new Response("not configured", { status: 500 });
        if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== (await webhookSecret(token))) {
          return new Response("Unauthorized", { status: 401 });
        }
        const update = (await request.json()) as any;
        // Owner approve/reject buttons on held (>=0.1 GRAM) withdrawals.
        const cb = update?.callback_query;
        if (cb) {
          const m = /^wd:(approve|reject):(.+)$/.exec(cb.data ?? "");
          const answer = (text: string) => fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ callback_query_id: cb.id, text, show_alert: true }),
          });
          if (!m) { await answer("Unknown action"); return Response.json({ ok: true }); }
          if (!OWNER_TG_IDS.includes(cb.from?.id)) { await answer("Owner only"); return Response.json({ ok: true }); }
          const { decideWithdrawal } = await import("@/lib/zro.functions");
          const r = await decideWithdrawal(m[2], m[1] === "approve");
          await answer(r.ok ? `${r.amount} GRAM — ${r.status}` : `Not done: ${r.status}`);
          if (cb.message?.chat?.id && cb.message?.message_id) {
            await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: cb.message.chat.id, message_id: cb.message.message_id, parse_mode: "HTML",
                text: `${cb.message.text ?? "Withdrawal"}\n\n<b>${r.ok ? r.status : "Not done: " + r.status}</b>`,
              }),
            });
          }
          return Response.json({ ok: true });
        }
        const msg = update?.message;
        const text: string = msg?.text ?? "";
        if (!msg?.chat?.id || !text.startsWith("/start")) return Response.json({ ok: true });
        const from = msg.from ?? {};
        const arg = text.split(" ")[1] ?? "";
        const ref = /^ref_?\d+$/.test(arg) ? Number(arg.replace(/\D/g, "")) : null;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: exists } = await supabaseAdmin.from("hor_users").select("tg_id").eq("tg_id", from.id).maybeSingle();
        if (!exists) {
          const refBy = ref && ref !== from.id ? ref : null;
          // Mining is free from join (no verification fee): the new user is
          // auto-verified with mining running, and the inviter earns the
          // flat invite reward for the join itself, exactly once (only the
          // insert that actually creates the row credits it).
          const now = new Date().toISOString();
          const ins = await supabaseAdmin.from("hor_users").insert({
            tg_id: from.id, username: from.username ?? null, first_name: from.first_name ?? null, ref_by: refBy,
            verified: true, verified_at: now, mining_from: now,
          } as any);
          if (!ins.error && refBy) {
            for (let attempt = 0; attempt < 3; attempt++) {
              const { data: inv } = await supabaseAdmin.from("hor_users").select("gram").eq("tg_id", refBy).maybeSingle();
              if (!inv) break;
              const { data: done } = await supabaseAdmin.from("hor_users")
                .update({ gram: round(Number(inv.gram) + INVITE_REWARD_GRAM) })
                .eq("tg_id", refBy).eq("gram", inv.gram).select("tg_id");
              if (done?.length) break;
            }
          }
        }

        const send = (fancy: boolean) => {
          const w = welcome(esc(from.first_name ?? ""), fancy, from.id);
          return fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: msg.chat.id, parse_mode: "HTML", photo: `${SITE}/bo-start.jpg`, caption: w.text, reply_markup: w.reply_markup }),
          });
        };
        const r = await send(true);
        // Custom emoji or coloured buttons can be refused for some bots; fall back to plain.
        if (!r.ok) {
          console.error("gram miner bot fancy send failed", r.status, await r.text());
          const r2 = await send(false);
          if (!r2.ok) console.error("gram miner bot plain send failed", r2.status, await r2.text());
        }
        return Response.json({ ok: true });
      },
    },
  },
});
