# GRAM Miner



This project was built with [Lovable](https://lovable.dev).

**Live app**: https://hidden-ore-rivalry.lovable.app · Bot: @Ceyominibot

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/5ca5574f-0b2d-4147-a25f-736a900a14cd).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## GRAM mining only

The whole app is GRAM mining: activate once (0.05 GRAM), mine with servers,
claim, watch unlimited clicked ads (every 1000 clicked ads = 0.3 GRAM milestone), invite friends, complete tasks
(flat 0.001 GRAM each; listing your own task costs 1 GRAM/24h), two biweekly
contests (prizes shown only as "up to 10,000 GRAM"), and GRAM withdrawals.
No dice/board, spin, games, season, lucky draw, bundles, premium pass or
second coin. Old routes `/games`, `/spin`, `/season` redirect to `/`;
`/store` redirects to `/servers`.

- **Payments**: straight from the player's TON wallet, memo
  `GRAM-<kind>-<ref>-<tg>-<nonce>`; kinds are only `V` (activation),
  `S` (mining server) and `T` (task listing), verified on-chain in
  `zroPayConfirm`. Free starter server mines after activation.
- **Payout pool (internal)**: every real GRAM earned (activation, servers,
  task listings) is written to `hor_profit_ledger`; ad-network revenue is
  logged by owners in `/101`. **10% of total profit** funds real payouts.
  Pool numbers are internal data — server + admin `/101` only, never shown
  in the user UI. Withdrawals of **0.05 GRAM or less auto-send**
  immediately and never queue/hold for caps, fraud, pool/reserve or
  global limits (existing pending ones, incl. legacy frozen/held rows,
  drain via the bot health GET `/api/public/zro/bot`, the keyed
  `POST /api/public/payout/retry`, or the user's wallet load); only
  **over 0.05 GRAM stays pending for owner/admin review** (approve in
  Telegram or `/101`, reject refunds the balance). Max 2
  withdrawals/user/24h still applies. Apply
  `bo-withdrawal-auto-005.sql` in Supabase.
- **Contests**: two automatic 14-day contests — top recruiters whose invites
  **paid activation**, and top **click-verified** ad watchers. Prize per
  contest = `min(10,000 GRAM, 10% of period profit)`, split over the top 10
  (40/25/15/10/5/2/1/1/0.5/0.5%). Cycles close/open via
  `POST /api/public/contests/tick` (header `x-tick-key` =
  sha256(`hor-contests-tick:` + bot token); schedule hourly with pg_cron) and
  lazily when the contests page loads.
- **Ads**: AdsGram reward/interstitial/task blocks + Monetag fallback, click
  condition (no tap on the ad = no reward), light random navigation
  interstitial, milestone reward (every 1000 clicked ads → 0.3 GRAM, unlimited); sponsored
  ad tasks look exactly like normal tasks and pay the same flat 0.001 GRAM each. Block ids in
  `src/lib/ads.ts` are placeholders — replace with this app's own blocks.
- **Invites**: each invited friend credits the inviter 0.001 GRAM directly
  to the `gram` column in the bot webhook (the old `hor_invite_reward` RPC
  credited the legacy `zro` column and is no longer called; `hor-schema.sql`
  has the updated function for fresh installs).
- Legacy DB columns/tables (`zro`, `energy`, `xp`, `spins`, `premium`,
  `game_*`, `hor_season_claims`, `hor_draw_entries`, `hor_tasks.reward_energy`)
  are unused and kept only so existing installs do not break.

### Launch checklist
1. Run `hor-schema.sql` once in the shared Supabase project (Apps 1).
2. Lovable secrets: `HOR_SUPABASE_URL`, `HOR_SUPABASE_PUBLISHABLE_KEY`,
   `HOR_SUPABASE_SERVICE_ROLE_KEY` (fallback: existing `SUPABASE_*`),
   `ZRO_BOT_TOKEN` (bot token, legacy env name), and
   `PAYOUT_WALLET_MNEMONIC` (24-word mnemonic of the funded payout wallet —
   enables automatic on-chain withdrawals; without it withdrawals stay
   pending for the admin queue in /101). Run `auto-payout.sql` once so
   paid withdrawals can store their tx hash and anti-scam review log.
   Optional `AI_REVIEW_API_KEY` (+ `AI_REVIEW_URL`/`AI_REVIEW_MODEL`,
   OpenAI-compatible) adds an AI second opinion before auto-payout;
   without it the deterministic fraud rules decide.
3. Replace AdsGram placeholder block ids in `src/lib/ads.ts`; set the bot
   webhook to `/api/public/zro/bot` with secret sha256(`zro-webhook:` + token).
4. Schedule the contests tick hourly (pg_cron → tick endpoint).
5. Confirm the receiving wallet in `src/hooks/use-ton-wallet.ts` /
   `src/lib/zro.functions.ts` (`PAY_TO`) and publish.
