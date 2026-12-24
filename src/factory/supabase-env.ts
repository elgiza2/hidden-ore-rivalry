import { appSlug } from "./runtime";

const BO_PROJECT_HOST = "lxgeetlobyhhytzndpct.supabase.co";

export type HorSupabaseEnv = {
  url: string;
  publishableKey: string;
  serviceRoleKey: string;
};

function read(env: NodeJS.ProcessEnv, names: string[]): string {
  for (const name of names) {
    const v = env[name]?.trim();
    if (v) return v;
  }
  return "";
}

/** Bo may use the existing SUPABASE_* fallbacks. Factory apps must set HOR_SUPABASE_*
 *  and never inherit Bo's committed .env URL. */
export function resolveHorSupabaseEnv(
  env: NodeJS.ProcessEnv = process.env,
  slug = appSlug(),
): HorSupabaseEnv {
  if (slug !== "bo") {
    const url = read(env, ["HOR_SUPABASE_URL", "VITE_HOR_SUPABASE_URL"]);
    const publishableKey = read(env, ["HOR_SUPABASE_PUBLISHABLE_KEY", "VITE_HOR_SUPABASE_PUBLISHABLE_KEY"]);
    const serviceRoleKey = read(env, ["HOR_SUPABASE_SERVICE_ROLE_KEY"]);
    if (!url || !publishableKey || !serviceRoleKey) {
      throw new Error("Factory apps require HOR_SUPABASE_URL, HOR_SUPABASE_PUBLISHABLE_KEY, and HOR_SUPABASE_SERVICE_ROLE_KEY");
    }
    return { url, publishableKey, serviceRoleKey };
  }
  const url = read(env, ["HOR_SUPABASE_URL", "SUPABASE_URL", "VITE_HOR_SUPABASE_URL", "VITE_SUPABASE_URL"]);
  const publishableKey = read(env, [
    "HOR_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
    "VITE_HOR_SUPABASE_PUBLISHABLE_KEY",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
  ]);
  const serviceRoleKey = read(env, ["HOR_SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
  if (!url || !serviceRoleKey) {
    throw new Error("Missing Supabase environment variable(s) for Bo");
  }
  return { url, publishableKey, serviceRoleKey };
}

export function isBoSupabaseUrl(url: string): boolean {
  return url.includes(BO_PROJECT_HOST);
}
