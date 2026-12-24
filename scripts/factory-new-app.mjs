#!/usr/bin/env node
/** Print a ready env block and next steps for one factory slug.
 *  Usage: node scripts/factory-new-app.mjs nile
 *  Does not create Telegram bots, Supabase projects, or Lovable apps. */
import { writeFile, mkdir } from "node:fs/promises";

const slug = (process.argv[2] ?? "").trim().toLowerCase();
const known = {
  bo: { name: "Bo", bot: "Ceyominibot" },
  nile: { name: "Nile Mine", bot: "OrbitPawsBot" },
  sahara: { name: "Sahara Mine", bot: "Notmineriobot" },
  cedar: { name: "Cedar Mine", bot: "Adeyappbot" },
};
if (!known[slug]) {
  console.error("Usage: node scripts/factory-new-app.mjs <bo|nile|sahara|cedar|new-slug>");
  console.error("For a brand-new slug, add it to src/factory/apps.ts first.");
  process.exit(1);
}

const app = known[slug];
const env = `# ${app.name} (${slug})
APP_SLUG=${slug}
VITE_APP_SLUG=${slug}
BOT_USERNAME=${app.bot}
VITE_BOT_USERNAME=${app.bot}
APP_PUBLIC_URL=https://YOUR-DEPLOY-HOST
VITE_APP_PUBLIC_URL=https://YOUR-DEPLOY-HOST
COMMUNITY_CHAT=@your_community
WITHDRAWALS_CHANNEL_URL=${slug === "bo" ? "@bogramio" : "https://t.me/+your_proof_invite"}
WITHDRAWALS_CHANNEL_ID=${slug === "bo" ? "@bogramio" : ""}
WITHDRAWAL_PROOF_CHAT_ID=${slug === "bo" ? "" : "-100xxxxxxxxxx"}
COMMUNITY_START_DATE=2026-12-24
DB_BACKEND=${slug === "bo" ? "" : "d1"}
ZRO_BOT_TOKEN=
WITHDRAWAL_WALLET_MNEMONIC=
PAYOUT_WALLET_MNEMONIC=
PAYOUT_RETRY_KEY=
${
  slug === "bo"
    ? `HOR_SUPABASE_URL=
HOR_SUPABASE_PUBLISHABLE_KEY=
HOR_SUPABASE_SERVICE_ROLE_KEY=
HOR_SUPABASE_SCHEMA=public`
    : "# Factory apps use Cloudflare D1 binding DB. No Supabase keys."
}
`;

await mkdir("factory/out", { recursive: true });
await writeFile(`factory/out/${slug}.env.example`, env);
console.log(env);
console.log(`Wrote factory/out/${slug}.env.example`);
console.log(
  slug === "bo"
    ? "Next: keep Bo on Supabase public.hor_*, publish, set webhook /api/public/zro/bot."
    : "Next: create the D1 database, apply sql/factory-init-d1.sql, bind DB in wrangler, publish, set webhook /api/public/zro/bot.",
);
