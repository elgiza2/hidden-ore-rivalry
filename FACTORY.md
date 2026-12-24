# Mini App factory

This repo stays the live **Bo** GRAM mining app by default (`APP_SLUG=bo`).
The factory layer selects branding, servers, ads, proof posts, cross-app tasks,
and 30-day community copy from `src/factory/apps.ts`.

## Product rules kept on purpose

- **Bo (`APP_SLUG=bo`)** stays unchanged: mining open, `verificationFeeTon: 0`, `gamesEnabled: false`, `/games` redirects to `/`.
- **Factory apps** (`nile`, `sahara`, `cedar`, and later daily apps) set `verificationFeeTon` between `0.05` and `0.09` and `gamesEnabled: true`.
- Withdrawals keep the current Bo rules: `<= 0.05` GRAM auto-send, `> 0.05` owner review, max 2 / user / 24h.
- Receiving wallet stays `UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a`.
- Payout mnemonic is read from `WITHDRAWAL_WALLET_MNEMONIC`, then `PAYOUT_WALLET_MNEMONIC`. Never commit a seed phrase.

## Day 1 example apps

| Slug     | Name        | Bot placeholder  | Theme          |
| -------- | ----------- | ---------------- | -------------- |
| `nile`   | Nile Mine   | `@NileMineBot`   | teal / gold    |
| `sahara` | Sahara Mine | `@SaharaMineBot` | sand / copper  |
| `cedar`  | Cedar Mine  | `@CedarMineBot`  | forest / amber |

Each Day 1 app has unique server names and prices, Monetag zone `8586235`, Arabic image withdrawal proofs, cross-app tasks, and 30 community posts.

| Slug | Verification fee | Games hub |
| --- | --- | --- |
| `bo` | 0 (open) | off, `/games` redirects home |
| `nile` | 0.05 TON once | on: tap race, memory match, ore catch |
| `sahara` | 0.07 TON once | on |
| `cedar` | 0.09 TON once | on |

Factory verification is a one-time on-chain payment to `UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a` with memo `GRAM-V-verify-<tg>-<nonce>`. Mining and withdrawals stay blocked until that payment confirms. Each mini-game pays `0.0001` GRAM once per UTC day after the score bar is met.

Factory apps do **not** use Bo's 3,000 GRAM gift/prize popup or the 5 GRAM withdrawal fee / 5 GRAM server gate. The only factory fee is the one-time verification payment. Do not apply `bo-gift-3000-withdrawal-fee.sql` on a factory Supabase project.

## Launch one app

1. Stay on the existing **Apps 1** Supabase project. Bo keeps `public.hor_*`. Each factory app gets its own schema: `nile_mine`, `sahara_mine`, `cedar_mine`.
2. Generate and run schema SQL: `node scripts/factory-init-schema.mjs nile_mine`. Then expose that schema in Dashboard → API → Exposed schemas. Do **not** apply `bo-gift-3000-withdrawal-fee.sql`.
3. Create the Telegram bot, Mini App, community channel, and withdrawals proof channel. Put the bot in the proof channel as admin with post rights.
4. Copy `.env` from `node scripts/factory-new-app.mjs nile` and fill secrets in the host (Lovable / Vercel). Set both `APP_SLUG` and `VITE_APP_SLUG`.
5. Set `APP_PUBLIC_URL` so `/tonconnect-manifest.json` serves that host, app name, and icon.
6. Set the bot webhook to `/api/public/zro/bot`.
7. Schedule:
   - `POST /api/public/contests/tick`
   - `POST /api/public/community/daily` with header `x-retry-key: PAYOUT_RETRY_KEY`
8. Publish. Confirm `GET /api/public/zro/bot` shows the app name.

## Add a fourth app

1. Add a config object in `src/factory/apps.ts` and register it in `FACTORY_APPS`.
2. Drop logo/icon/server art under `public/factory/<slug>/`.
3. Run `node scripts/generate-factory-assets.mjs` after extending that script, or add the files by hand.
4. Cross-app tasks pick up the new slug automatically.

## Cloudflare Workers

```
APP_SLUG=nile VITE_APP_SLUG=nile npm run build:cloudflare
node scripts/factory-wrangler.mjs nile
npx wrangler deploy --dry-run -c deploy/cloudflare/nile.wrangler.jsonc
```

Factory deploys must set `HOR_SUPABASE_URL`, `HOR_SUPABASE_PUBLISHABLE_KEY`, `HOR_SUPABASE_SERVICE_ROLE_KEY`, and optionally `HOR_SUPABASE_SCHEMA`. They must not inherit Bo's committed `.env` `SUPABASE_URL`.

## Ads

- Bo stays AdsGram-only.
- Day 1 factory apps also load `https://libtl.com/sdk.js` with zone `8586235`.
