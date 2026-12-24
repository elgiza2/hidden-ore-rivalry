#!/usr/bin/env node
/** Print a ready env block and next steps for one factory slug.
 *  Usage: node scripts/factory-new-app.mjs nile
 *  Does not create Telegram bots, Supabase projects, or Lovable apps. */
import { writeFile, mkdir } from "node:fs/promises";

const slug = (process.argv[2] ?? "").trim().toLowerCase();
const known = {
  bo: { name: "Bo", bot: "Ceyominibot" },
  nile: { name: "Nile Mine", bot: "NileMineBot" },
  sahara: { name: "Sahara Mine", bot: "SaharaMineBot" },
  cedar: { name: "Cedar Mine", bot: "CedarMineBot" },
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
WITHDRAWALS_CHANNEL_ID=@your_withdrawals
COMMUNITY_START_DATE=2026-12-24
ZRO_BOT_TOKEN=
WITHDRAWAL_WALLET_MNEMONIC=
PAYOUT_WALLET_MNEMONIC=
PAYOUT_RETRY_KEY=
HOR_SUPABASE_URL=
HOR_SUPABASE_PUBLISHABLE_KEY=
HOR_SUPABASE_SERVICE_ROLE_KEY=
HOR_SUPABASE_SCHEMA=${slug === "bo" ? "public" : `${slug}_mine`}
`;

await mkdir("factory/out", { recursive: true });
await writeFile(`factory/out/${slug}.env.example`, env);
console.log(env);
console.log(`Wrote factory/out/${slug}.env.example`);
console.log("Next: run node scripts/factory-init-schema.mjs <schema>, expose the schema in Supabase API settings, set HOR_SUPABASE_* secrets, publish, set webhook /api/public/zro/bot.");
