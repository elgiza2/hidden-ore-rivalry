#!/usr/bin/env node
/** Write a Cloudflare Wrangler config for one APP_SLUG.
 *  Usage: node scripts/factory-wrangler.mjs nile
 *  Build first: NITRO_PRESET=cloudflare_module npm run build */
import { writeFile, mkdir } from "node:fs/promises";

const slug = (process.argv[2] ?? "").trim().toLowerCase();
const known = {
  bo: "bo-gram-miner",
  nile: "nile-mine",
  sahara: "sahara-mine",
  cedar: "cedar-mine",
};
if (!known[slug]) {
  console.error("Usage: node scripts/factory-wrangler.mjs <bo|nile|sahara|cedar>");
  process.exit(1);
}

const config = {
  $schema: "../../node_modules/wrangler/config-schema.json",
  name: known[slug],
  compatibility_date: "2026-12-24",
  compatibility_flags: ["nodejs_compat"],
  main: "../../.output/server/index.mjs",
  assets: { directory: "../../.output/public", binding: "ASSETS" },
  no_bundle: true,
  observability: { enabled: true, traces: { enabled: true } },
  vars: {
    APP_SLUG: slug,
    VITE_APP_SLUG: slug,
    ...(slug === "bo" ? {} : { DB_BACKEND: "d1" }),
  },
  ...(slug === "bo"
    ? {}
    : {
        d1_databases: [
          {
            binding: "DB",
            database_name: `${slug}-mine-db`,
            database_id: `00000000-0000-4000-8000-00000000000${slug === "nile" ? "1" : slug === "sahara" ? "2" : "3"}`,
          },
        ],
      }),
};

await mkdir("deploy/cloudflare", { recursive: true });
const path = `deploy/cloudflare/${slug}.wrangler.jsonc`;
await writeFile(path, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Wrote ${path}`);
console.log(
  `Build: NITRO_PRESET=cloudflare_module APP_SLUG=${slug} VITE_APP_SLUG=${slug} npm run build`,
);
console.log(`Dry run: npx wrangler deploy --dry-run -c ${path}`);
