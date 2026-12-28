#!/usr/bin/env node
/** Print schema SQL for one factory app.
 *  Usage: node scripts/factory-init-schema.mjs nile_mine
 *  Does not connect to Supabase. Paste the output into the Apps 1 SQL editor. */
import { readFile } from "node:fs/promises";

const schema = (process.argv[2] ?? "").trim();
if (!/^[a-z][a-z0-9_]*$/.test(schema) || schema === "public") {
  console.error("Usage: node scripts/factory-init-schema.mjs <schema_name>");
  console.error("Example: node scripts/factory-init-schema.mjs nile_mine");
  process.exit(1);
}
const sql = await readFile(new URL("../sql/factory-init-schema.sql", import.meta.url), "utf8");
process.stdout.write(sql.replaceAll("__SCHEMA__", schema));
