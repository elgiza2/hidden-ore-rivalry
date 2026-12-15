# Secret Miner Battle Club

استورد المستودع ده 
https://github.com/elgiza2/your-secret-bot

ثم هتعيد تصميمه بالكامل بتصميم نظيف جدا iOS 27.5 زجاجي نظيف بسيط

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://secret-miner-battle-club.lovable.app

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

## Real GRAM payouts, mining servers & contests (hor_*)

- **Activation**: 0.08 GRAM one-time fee gates earning/mining (existing TON
  payment flow, memo `ZRO-V-...`). Free starter server mines after activation;
  bigger servers are sold in the store (memo kind `S`).
- **Payout pool**: every real GRAM earned (activation, servers, pass, store,
  draw, task listings) is written to `hor_profit_ledger`; ad-network revenue
  is logged by owners in `/101`. **10% of total profit** funds real payouts
  (10 GRAM profit → 1 GRAM pool). GRAM withdrawals are rejected above the
  available pool, reserve their amount while `pending`, and owners
  approve/reject them in `/101` (reject refunds the balance).
- **Contests**: two automatic 14-day contests — top recruiters whose invites
  **paid activation**, and top **click-verified** ad watchers. Prize per
  contest = `min(10,000 GRAM, 10% of period profit)`, split over the top 10
  (40/25/15/10/5/2/1/1/0.5/0.5%). Cycles close/open via
  `POST /api/public/contests/tick` (header `x-tick-key` =
  sha256(`hor-contests-tick:` + bot token); schedule hourly with pg_cron) and
  lazily when the contests page loads.
- **Ads**: AdsGram reward/interstitial/task blocks + Monetag fallback, click
  condition (no tap on the ad = no reward), light random navigation
  interstitial, daily chest (10 clicked ads → 0.01 GRAM). Block ids in
  `src/lib/ads.ts` are placeholders — replace with this app's own blocks.

### Launch checklist
1. Run `hor-schema.sql` once in the shared Supabase project (Apps 1).
2. Lovable secrets: `HOR_SUPABASE_URL`, `HOR_SUPABASE_PUBLISHABLE_KEY`,
   `HOR_SUPABASE_SERVICE_ROLE_KEY` (fallback: existing `SUPABASE_*`),
   `ZRO_BOT_TOKEN` (new bot token).
3. Replace AdsGram placeholder block ids in `src/lib/ads.ts`; set the bot
   webhook to `/api/public/zro/bot` with secret sha256(`zro-webhook:` + token).
4. Schedule the contests tick hourly (pg_cron → tick endpoint).
5. Confirm the receiving wallet in `src/hooks/use-ton-wallet.ts` /
   `src/lib/zro.functions.ts` (`PAY_TO`) and publish.
