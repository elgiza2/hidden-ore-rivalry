# Mini App factory

This repo stays the live **Bo** GRAM mining app by default (`APP_SLUG=bo`).
The factory layer selects branding, servers, ads, proof posts, cross-app tasks,
and 30-day community copy from `src/factory/apps.ts`.

## Product rules kept on purpose

- **Bo (`APP_SLUG=bo`)** stays unchanged: mining open, `verificationFeeTon: 0`, `gamesEnabled: false`, `/games` redirects to `/`, Supabase `public.hor_*`.
- **Factory apps** (`nile`, `sahara`, `cedar`, and later daily apps) set `verificationFeeTon` between `0.05` and `0.09` and `gamesEnabled: true`.
- Factory apps use **Cloudflare D1** (`env.DB`). They do not need a Supabase URL or service role key.
- Withdrawals keep the current Bo rules: `<= 0.05` GRAM auto-send, `> 0.05` owner review, max 2 / user / 24h.
- Receiving wallet stays `UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a`.
- Payout mnemonic is read from `WITHDRAWAL_WALLET_MNEMONIC`, then `PAYOUT_WALLET_MNEMONIC`. Never commit a seed phrase.

## Day 1 example apps

| Slug     | Name        | Bot               | Community | Proof invite                         | Theme         |
| -------- | ----------- | ----------------- | --------- | ------------------------------------ | ------------- |
| `nile`   | Nile Mine   | `@OrbitPawsBot`   | `@ggrmini` | `https://t.me/+woJ49mwdo7oxNDU0`    | teal / gold   |
| `sahara` | Sahara Mine | `@Notmineriobot`  | `@noveoi`  | `https://t.me/+GxL2kLV-2VY1MGNk`    | sand / copper |
| `cedar`  | Cedar Mine  | `@Adeyappbot`     | `@adeyiio` | `https://t.me/+cF1UGs-IqyNkNzhk`    | forest / amber |

Each Day 1 app has unique English server names and prices, Monetag zone `8586235`, English image withdrawal proofs, cross-app tasks, and 30 English community posts. Factory apps are English-only.

| Slug | Verification fee | Games hub |
| --- | --- | --- |
| `bo` | 0 (open) | off, `/games` redirects home |
| `nile` | 0.05 TON once | on: tap race, memory match, ore catch |
| `sahara` | 0.07 TON once | on |
| `cedar` | 0.09 TON once | on |

Factory verification is a one-time on-chain payment to `UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a` with memo `GRAM-V-verify-<tg>-<nonce>`. Mining and withdrawals stay blocked until that payment confirms. Each mini-game pays `0.0001` GRAM once per UTC day after the score bar is met.

Factory apps do **not** use Bo's 3,000 GRAM gift/prize popup or the 5 GRAM withdrawal fee / 5 GRAM server gate. The only factory fee is the one-time verification payment.

Private proof channels post with `WITHDRAWAL_PROOF_CHAT_ID` (`-100…`). The Mini App and buttons keep showing the invite URL. Captions and buttons contain zero emoji.

## Launch one factory app

1. Create the isolated D1 database and put its id in the Wrangler config:
   ```
   npx wrangler d1 create nile-mine-db
   ```
   The Day 1 Wrangler files already contain the live D1 ids and `https://<slug>-mine.elgizanewio.workers.dev` public URLs.
2. Apply the SQLite schema:
   ```
   npx wrangler d1 execute nile-mine-db --remote --file=sql/factory-init-d1.sql -c deploy/cloudflare/nile.wrangler.jsonc
   ```
3. Create the Telegram bot, Mini App, community channel, and private withdrawals proof channel. Put the bot in the proof channel as admin with post rights. Set `WITHDRAWAL_PROOF_CHAT_ID` to the numeric `-100…` id.
4. Copy `.env` from `node scripts/factory-new-app.mjs nile` and fill secrets. Set both `APP_SLUG` and `VITE_APP_SLUG`. Do not set Supabase keys for factory apps.
5. Set `APP_PUBLIC_URL` so `/tonconnect-manifest.json` serves that host, app name, and icon.
6. Build and deploy:
   ```
   APP_SLUG=nile VITE_APP_SLUG=nile npm run build:cloudflare
   npx wrangler deploy -c deploy/cloudflare/nile.wrangler.jsonc
   ```
7. Set the bot webhook to `/api/public/zro/bot`.
8. Schedule:
   - `POST /api/public/contests/tick`
   - `POST /api/public/community/daily` with header `x-retry-key: PAYOUT_RETRY_KEY`
9. Confirm `GET /api/public/zro/bot` shows the app name.

Repeat with `sahara` / `sahara-mine-db` and `cedar` / `cedar-mine-db`.

## Add a fourth app

1. Add a config object in `src/factory/apps.ts` and register it in `FACTORY_APPS`.
2. Drop logo/icon/server art under `public/factory/<slug>/`.
3. Run `node scripts/generate-factory-assets.mjs` after extending that script, or add the files by hand.
4. Create `<slug>-mine-db`, apply `sql/factory-init-d1.sql`, and write `deploy/cloudflare/<slug>.wrangler.jsonc` with `d1_databases` binding `DB`.
5. Cross-app tasks pick up the new slug automatically.

## Cloudflare Workers

```
APP_SLUG=nile VITE_APP_SLUG=nile npm run build:cloudflare
npx wrangler deploy --dry-run -c deploy/cloudflare/nile.wrangler.jsonc
```

When `env.DB` is present, or `DB_BACKEND=d1`, every `hor_*` read and write goes to D1. Bo falls back to Supabase when `env.DB` is absent.

## Ads

- Bo stays AdsGram-only.
- Day 1 factory apps also load `https://libtl.com/sdk.js` with zone `8586235`.
