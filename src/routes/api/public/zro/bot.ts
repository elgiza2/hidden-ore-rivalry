// Telegram webhook for @Treoibot: answers /start with the Fero welcome and records invites.
import { APP_NAME, APP_VERSION } from "@/lib/zro-brand";
import { plainButton, tgButton, type TgButton } from "@/lib/tg-buttons";

/** Owner tg_ids get an extra admin button in /start (mirrors OWNER_TG_IDS). */
const OWNER_TG_IDS = [6657246146];
import { createFileRoute } from "@tanstack/react-router";

const SITE = "https://fero-mine.elgizastone.workers.dev";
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
  const text =
    `<b>${c.hi} ${name || c.you} — ${APP_NAME}</b>\n\n` +
    `<b>${c.l1}</b>\n\n` +
    `<b>${c.l2}</b>\n` +
    `<b>${c.l3}</b>\n\n` +
    `<b>Community: @oraien</b>\n` +
    `#r`;
  const share = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/Treoibot?startapp=ref_${tg}`)}&text=${encodeURIComponent("Mine GRAM with me on Fero")}`;
  const defs: TgButton[][] = [
    [tgButton(`[${c.play} #g]`, { web_app: { url: APP_URL } }), tgButton(`[${c.invite} #p]`, { url: share })],
    [tgButton(`[${c.community} #p]`, { url: "https://t.me/oraien" }), tgButton(`[${c.withdrawals} #p]`, { web_app: { url: `${SITE}/wallet` } })],
  ];
  if (OWNER_TG_IDS.includes(tg)) defs.push([tgButton(`[${c.admin} #p]`, { web_app: { url: `${SITE}/101` } })]);
  return { text, reply_markup: { inline_keyboard: defs.map((row) => row.map(plainButton)) } };
}

const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

export const Route = createFileRoute("/api/public/zro/bot")({
  server: {
    handlers: {
      // Deploy health check: confirms the live build + that secrets exist
      // (never values) AND runs the post-publish ticks:
      // 1) Frost video broadcast auto-start (frost-video-2026-12-22): every hit
      //    sends the next batch of at most 100 not-yet-marked Fero users,
      //    paced at <=25 msg/s, and reports frostBroadcast
      //    { sent, failed, remaining, done, ... }. Hit again while
      //    remaining > 0; once done=true a completion marker makes this a
      //    permanent no-op (per-user dedupe: nobody ever gets it twice).
      //    Runs first so a slow payout drain can never starve the launch;
      //    it is bounded to a few seconds and one query once done.
      // 2) Miner Pass announcement (Hamza 2026-12-19): first hit after
      //    boo-miner-pass.sql is applied + publish posts once to @oraien
      //    and broadcasts the next batch of at most 100 Fero users; hit
      //    again while minerPassAnnouncement.broadcast.remaining > 0.
      //    Deduped per user + community (nobody/post ever repeats), and
      //    it sends nothing at all until the SQL table exists.
      // 3) Referral contest (Hamza 2026-12-19): first hit after
      //    boo-referral-contest.sql is applied + publish ACTIVATES the
      //    2-day contest (100 GRAM, owner-funded, top referrer by
      //    verified + active referrals), posts once to @oraien and
      //    broadcasts the next batch of at most 100 Fero users; hit again
      //    while referralContest.launch.broadcast.remaining > 0. After
      //    the window ends, hits finalize the winners and send the
      //    deduped result post/broadcast + owner approval notice.
      //    Nothing is sent before the SQL exists, and the prize is
      //    never auto-paid (owner approval + funded wallet required).
      // 4) Gift announcement (Hamza 2026-12-19): first hit after
      //    boo-gift-3000-withdrawal-fee.sql is applied + publish posts
      //    once to @oraien (+3,000 GRAM gift, 5 GRAM withdrawal fee)
      //    and broadcasts the next batch of at most 100 Fero users; hit
      //    again while giftAnnouncement.broadcast.remaining > 0.
      //    Deduped; sends nothing until the SQL claim table exists.
      // 5) Pending-withdrawal fee notice (Hamza 2026-12-19): PRIVATE
      //    message (no community post) to every user whose pending GRAM
      //    withdrawal still owes the 5 GRAM verification fee — pay it
      //    from your own wallet first so the withdrawal is accepted.
      //    Batch of at most 100 users per hit; hit again while
      //    pendingFeeNotice.remaining > 0. Deduped per withdrawal id
      //    (nobody is notified twice about the same withdrawal), and it
      //    sends nothing until boo-withdrawal-fee-wallet.sql is applied.
      // 6) Monthly-prize reminder (Hamza 2026-12-19): PRIVATE message
      //    (no community post) to every Fero user — your 3,000 GRAM prize
      //    is in your balance, go to Wallet, claim the withdrawal, pay
      //    the 5 GRAM verification fee from your own wallet first.
      //    Batch of at most 100 users per hit; hit again while
      //    prizeReminder.remaining > 0. Deduped per user + completion
      //    seal (nobody twice, later joiners never), and it sends
      //    nothing until the gift SQL is applied.
      // 7) Server-gate notice (Hamza 2026-12-20): PRIVATE message (no
      //    community post) to every user who paid the 5 GRAM verification
      //    fee on a pending GRAM withdrawal but has not bought a 5 GRAM
      //    server yet — buy the server first so the withdrawal is
      //    accepted. Batch of at most 100 users per hit; hit again while
      //    serverGateNotice.remaining > 0. Deduped per withdrawal id
      //    (nobody is notified twice about the same withdrawal).
      // 8) Drains pending auto-send withdrawals: hitting this URL after
      //    publish sends the oldest 10 pending rows of 0.05 GRAM OR LESS
      //    now (Hamza 2026-12-19: no caps/fraud/pool/global hold, legacy
      //    frozen/held rows included), sequentially, to their stored
      //    addresses only — >0.05 rows are never touched (owner review), the
      //    DB claim + sequential queue prevent double-pay, and an
      //    underfunded payout wallet stops the drain with the reason in
      //    payoutDrain.results. Hit again for the next batch of 10.
      GET: async () => {
        // Fero launch gate: announcement/broadcast ticks (gift 3,000, prize
        // 3,000, monthly prize, fee/server notices, Miner Pass, referral
        // contest, Frost cross-promo) stay OFF until the owner sets
        // BOO_ANNOUNCE_TICKS=1 after funding + own channels exist. The
        // 3,000/5 offer additionally needs boo_gift_gate activation.
        // Payout drain + health always run.
        if (process.env["BOO_ANNOUNCE_TICKS"] !== "1") {
          let payoutDrain: unknown = null;
          try {
            const { db, drainAutoSendWithdrawals, readGiftGate, retryWithdrawalProofs } = await import("@/lib/zro.functions");
            const sb = await db();
            const proofRetry = await retryWithdrawalProofs(sb, 2).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
            payoutDrain = await drainAutoSendWithdrawals(sb, 1);
            const gate = await readGiftGate(sb).catch(() => ({ active: false, fundedGram: 0 }));
            const { withdrawalsChannelHealth } = await import("@/lib/withdrawal-channel.server");
            const channel = await withdrawalsChannelHealth().catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
            // Fero Packs announcement (Hamza 2026-12-26): the ONLY announce
            // tick allowed while the launch gate is off — community post
            // once + next broadcast batch, deduped + sealed.
            let feroPacks: unknown = null;
            try {
              const { sendFeroPacksTick } = await import("@/lib/fero-packs-broadcast.server");
              feroPacks = await sendFeroPacksTick();
            } catch (e) {
              feroPacks = { error: e instanceof Error ? e.message : String(e) };
            }
            let feroMining: unknown = null;
            try {
              const { sendFeroMiningTick } = await import("@/lib/fero-mining-broadcast.server");
              feroMining = await sendFeroMiningTick();
            } catch (e) {
              feroMining = { error: e instanceof Error ? e.message : String(e) };
            }
            let frostSunrise: unknown = null;
            try {
              const { sendFrostSunriseTick } = await import("@/lib/frost-sunrise-broadcast.server");
              frostSunrise = await sendFrostSunriseTick();
            } catch (e) {
              frostSunrise = { error: e instanceof Error ? e.message : String(e) };
            }
            return Response.json({
              ok: true, app: APP_NAME, version: APP_VERSION,
              botToken: !!(process.env["ZRO_BOT_TOKEN"]||process.env["BOT_TOKEN"]||process.env["FERO_BOT_TOKEN"]), payoutWallet: !!process.env["PAYOUT_WALLET_MNEMONIC"],
              announceTicks: false, giftGateActive: gate.active, payoutDrain, proofRetry, channel, feroPacks, feroMining, frostSunrise,
            });
          } catch (e) {
            return Response.json({
              ok: true, app: APP_NAME, version: APP_VERSION,
              botToken: !!(process.env["ZRO_BOT_TOKEN"]||process.env["BOT_TOKEN"]||process.env["FERO_BOT_TOKEN"]), payoutWallet: !!process.env["PAYOUT_WALLET_MNEMONIC"],
              announceTicks: false, giftGateActive: false,
              payoutDrain: { error: e instanceof Error ? e.message : String(e) },
            });
          }
        }
        // Prize-3000 private photo broadcast (Hamza 2026-12-20): next
        // batch of <=100 Fero users per hit, deduped + sealed; hit again
        // while prize3000Broadcast.remaining > 0. No channel post.
        let prize3000Broadcast: unknown = null;
        try {
          const { sendPrize3000Tick } = await import("@/lib/prize-3000-broadcast.server");
          prize3000Broadcast = await sendPrize3000Tick();
        } catch (e) {
          prize3000Broadcast = { error: e instanceof Error ? e.message : String(e) };
        }
        let frostBroadcast: unknown = null;
        try {
          const { sendFrostBroadcastAutoBatch } = await import("@/lib/frost-broadcast.server");
          frostBroadcast = await sendFrostBroadcastAutoBatch();
        } catch (e) {
          frostBroadcast = { error: e instanceof Error ? e.message : String(e) };
        }
        let feroPacksBroadcast: unknown = null;
        try {
          const { sendFeroPacksBroadcastAutoBatch } = await import("@/lib/fero-packs-broadcast.server");
          feroPacksBroadcast = await sendFeroPacksBroadcastAutoBatch();
        } catch (e) {
          feroPacksBroadcast = { error: e instanceof Error ? e.message : String(e) };
        }
        let minerPassAnnouncement: unknown = null;
        try {
          const { sendMinerPassAnnouncementTick } = await import("@/lib/miner-pass-broadcast.server");
          minerPassAnnouncement = await sendMinerPassAnnouncementTick();
        } catch (e) {
          minerPassAnnouncement = { error: e instanceof Error ? e.message : String(e) };
        }
        let referralContest: unknown = null;
        try {
          const { sendReferralContestTick } = await import("@/lib/referral-contest.server");
          referralContest = await sendReferralContestTick();
        } catch (e) {
          referralContest = { error: e instanceof Error ? e.message : String(e) };
        }
        let giftAnnouncement: unknown = null;
        try {
          const { sendGiftAnnouncementTick } = await import("@/lib/gift-3000-broadcast.server");
          giftAnnouncement = await sendGiftAnnouncementTick();
        } catch (e) {
          giftAnnouncement = { error: e instanceof Error ? e.message : String(e) };
        }
        const pendingFeeNotice = { disabled: true }; // 5 GRAM fee removed
        let monthlyPrizePost: unknown = null;
        try {
          const { sendMonthlyPrizePostTick } = await import("@/lib/monthly-prize-post.server");
          monthlyPrizePost = await sendMonthlyPrizePostTick();
        } catch (e) {
          monthlyPrizePost = { error: e instanceof Error ? e.message : String(e) };
        }
        let prizeReminder: unknown = null;
        try {
          const { sendPrizeReminderTick } = await import("@/lib/prize-reminder-broadcast.server");
          prizeReminder = await sendPrizeReminderTick();
        } catch (e) {
          prizeReminder = { error: e instanceof Error ? e.message : String(e) };
        }
        const serverGateNotice = { disabled: true }; // server gate removed
        let payoutDrain: unknown = null;
        try {
          const { db, drainAutoSendWithdrawals } = await import("@/lib/zro.functions");
          payoutDrain = await drainAutoSendWithdrawals(await db(), 10);
        } catch (e) {
          payoutDrain = { error: e instanceof Error ? e.message : String(e) };
        }
        // No payout-wallet addresses/balances here: this GET is public and
        // broadcasting the wallet balance helps time a drain. Owner checks
        // balances in /101.
        let pendingWithdrawals: number | null = null;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { count } = await (supabaseAdmin.from("boo_withdrawals") as any)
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
          botToken: !!(process.env["ZRO_BOT_TOKEN"]||process.env["BOT_TOKEN"]||process.env["FERO_BOT_TOKEN"]), payoutWallet: !!process.env["PAYOUT_WALLET_MNEMONIC"],
          pendingWithdrawals, payoutDrain, channel, prize3000Broadcast, frostBroadcast, feroPacksBroadcast, minerPassAnnouncement, referralContest, giftAnnouncement, pendingFeeNotice, monthlyPrizePost, prizeReminder, serverGateNotice,
        });
      },
      POST: async ({ request }) => {
        const token = process.env["ZRO_BOT_TOKEN"]||process.env["BOT_TOKEN"]||process.env["FERO_BOT_TOKEN"];
        if (!token) return new Response("not configured", { status: 500 });
        if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== (await webhookSecret(token))) {
          return new Response("Unauthorized", { status: 401 });
        }
        const update = (await request.json()) as any;
        // Owner approve/reject buttons on held (>0.05 GRAM) withdrawals.
        const cb = update?.callback_query;
        if (cb) {
          const answer = (text: string) => fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ callback_query_id: cb.id, text, show_alert: true }),
          });
          // Owner approve button for the referral-contest prize payout.
          // The prize is owner-funded and never auto-paid: this explicit
          // tap (owner tg_id only) is what sends it, and only when the
          // payout wallet actually holds enough GRAM.
          const rc = /^rc:approve:(.+)$/.exec(cb.data ?? "");
          if (rc) {
            if (!OWNER_TG_IDS.includes(cb.from?.id)) { await answer("Owner only"); return Response.json({ ok: true }); }
            const { approveReferralContestPayout } = await import("@/lib/referral-contest.server");
            const r = await approveReferralContestPayout(rc[1], cb.from.id);
            const summary = r.paid.length
              ? `Paid ${r.paid.map((p) => `${p.amountGram} GRAM`).join(", ")}`
              : r.underfunded
                ? "Not sent: payout wallet underfunded. Fund it, then approve again."
                : r.awaitingWallet.length
                  ? "Winner has no linked wallet yet. They were asked to link one."
                  : `Status: ${r.status}`;
            await answer(summary);
            if (cb.message?.chat?.id && cb.message?.message_id) {
              await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  chat_id: cb.message.chat.id, message_id: cb.message.message_id, parse_mode: "HTML",
                  text: `${cb.message.text ?? "Referral contest"}\n\n<b>${summary}</b>`,
                }),
              });
            }
            return Response.json({ ok: true });
          }
          const m = /^wd:(approve|reject):(.+)$/.exec(cb.data ?? "");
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

        try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: exists } = await supabaseAdmin.from("boo_users").select("tg_id").eq("tg_id", from.id).maybeSingle();
        if (!exists) {
          const refBy = ref && ref !== from.id ? ref : null;
          const ins = await supabaseAdmin.from("boo_users").insert({
            tg_id: from.id, username: from.username ?? null, first_name: from.first_name ?? null, ref_by: refBy,
          });
          // Invite reward is paid server-side only when the invitee actually
          // pays activation (zroPayConfirm) — fake signups earn nothing.
          void ins;
        }
        } catch (e) { console.error("fero start db unavailable", e); }

        const send = (fancy: boolean) => {
          const w = welcome(esc(from.first_name ?? ""), fancy, from.id);
          return fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: msg.chat.id, parse_mode: "HTML", photo: `${SITE}/boo-start.jpg`, caption: w.text, reply_markup: w.reply_markup }),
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
