import { appSlug } from "./runtime";

function readBackend(): string {
  if (typeof process === "undefined") return "";
  return (process.env["DB_BACKEND"] ?? "").trim().toLowerCase();
}

/** Bo stays on Supabase unless D1 is explicitly bound. Factory apps use D1. */
export function shouldUseD1(opts: { slug?: string; hasBinding?: boolean } = {}): boolean {
  const slug = opts.slug ?? appSlug();
  const backend = readBackend();
  if (opts.hasBinding) return true;
  if (backend === "d1") return true;
  if (backend === "supabase") return false;
  return slug !== "bo";
}
