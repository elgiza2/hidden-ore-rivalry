<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Boo (renamed from GRAM Miner 2026-12-15) is GRAM mining ONLY: no account verification/activation fee (removed 2026-12-21, mining open to all), mining servers, claim, clicked ads (server pace caps since 2026-12-19 security audit: 60/hour, 300/day, >=10s apart — the clicked flag is client-reported; 1000 clicked ads = 0.3 GRAM milestone, repeatable; the every-10-ads chest was cancelled 2026-12-15 — do not re-add it), invites, tasks + sponsored ad tasks (flat 0.001 GRAM each, identical row design), biweekly contests, GRAM withdrawals. No dice/board, spin, games, season, lucky draw, bundles, energy/XP, or second coin — do not re-add them. Sole exception (Hamza 2026-12-19): Boo Miner Pass, 1.75 GRAM/30 days, cosmetic/convenience ONLY (gold mine frame + 24h longer storage; never a mining-rate/yield change, never withdrawable currency; GRAM wallet payment only, no Stars/ads; boo-miner-pass.sql). Old routes /games, /spin, /season redirect to /; /store redirects to /servers.
- Economy constants (activation fee, min withdraw, task/invite rewards, servers, pool, contests) live only in src/lib/boo-economy.ts as pure functions with tests, shared by UI and server.
- The payout pool is internal data: pool/profit numbers appear only in server code and admin /101, never in user-facing UI, and contest prizes are shown only as "up to 10,000 GRAM" (no profit-derived estimates).
- Payments are memo kinds S (server) / T (task listing) / C (paid contest entry, 0.5 GRAM, pool = 70% of entries capped at 1,000 GRAM — never a fixed 1,000 prize) / P (Miner Pass, ref `pass`, 1.75 GRAM) only, memo `GRAM-<kind>-<ref>-<tg>-<nonce>`, verified on-chain in zroPayConfirm.
- All app images are imported through src/lib/zro-assets.ts so pages never reference image files directly. Internal file/function names keep the legacy zro prefix; nothing user-facing may say ZRO.
- TON wallet connect is loaded lazily via src/hooks/use-ton-wallet.ts (browser-only lib).
- Browser and server Supabase clients both use the project-linked backend from env; the app uses boo_* tables (boo-schema.sql in repo root) in the shared Supabase project; never drop or rename other apps' tables. Real GRAM payouts are funded by 10% of profit (boo_profit_ledger); contests run on a 14-day auto cycle (src/lib/boo-economy.ts). Legacy columns/tables (zro/energy/xp/spins/premium/game_*, season/draw tables, reward_energy) are unused — leave them in the DB.
- Full-screen views take over Telegram's Back button through src/lib/tg-back.ts (setBackOverride); the root back handler checks it before navigating.
- Arabic is the i18n key language; Persian output shares the Arabic script, so never detect "untranslated" by script alone — track dictionary misses.

- Referral contest (Hamza 2026-12-19, boo-referral-contest.sql): ONE 2-day window from activation (first health tick GET /api/public/zro/bot after SQL applied + publish; that tick also posts @boogramio + broadcasts, deduped, bold button, no emoji/raw links; result post/broadcast + owner DM after the window). Top referrer by verified + active referrals in-window wins 100 GRAM, ties split equally; anti-fraud in src/lib/referral-contest.ts (verified_at in window + real activity, no banned/self/loop/shared-wallet, dedupe). The prize is an OWNER-FUNDED liability, never pool money and never auto-paid: winners wait pending_owner_approval until the owner approves (Telegram DM button or /101) AND the payout wallet holds enough GRAM, else approved_unfunded and nothing sends.
- Withdrawals (Hamza 2026-12-19, supersedes the 0.09/caps rule): <=0.05 GRAM auto-sends immediately and must NOT queue/hold for account/address/global caps, fraud score/verdict, pool/reserve solvency or a dust minimum — legacy frozen_review/owner_hold small rows drain too (only the brief pre-debit 'checking' state waits). Only >0.05 GRAM is owner/admin review (Telegram approve/reject or /101; reject refunds). Preserved: max 2 withdrawals/user/24h counting paid+pending+processing (third blocked at creation, SQL trigger), and idempotency via the conditional pending->processing claim + sequential queue (no double-pay). Owner tg_id-only identity, owner's own exempt from review/max-2. Apply boo-withdrawal-auto-005.sql in Supabase (releases legacy small holds + guard trigger + max-2 re-assert); boo-security-hardening.sql §7 mirrors it.
- Gift + withdrawal fee (Hamza 2026-12-19, boo-gift-3000-withdrawal-fee.sql): +3,000 GRAM balance ONCE per account (existing backfill + new-user insert trigger, claim PK per tg_id, paid/unverified alike; ~4.9M GRAM liability he confirmed). Every NEW withdrawal debits entered amount + 5 GRAM fee (entered = sent on-chain; fee_gram recorded; reject refunds amount+fee; pre-rule rows fee 0, never retro-charged). <=0.05 still auto-send no hold, >0.05 review, max 2/user/24h. Announcement tick in health GET (giftAnnouncement), sends nothing until SQL applied.
