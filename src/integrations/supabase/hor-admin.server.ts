// Schema-scoped service-role client. Bo stays on public; factory apps use
// their own schema and never fall back to Bo's committed .env URL.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { appDbSchema, appSlug } from "@/factory/runtime";
import { resolveHorSupabaseEnv } from "@/factory/supabase-env";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (isNewSupabaseApiKey(supabaseKey) && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

function createHorAdminClient() {
  const { url, serviceRoleKey } = resolveHorSupabaseEnv();
  const schema = appDbSchema();
  return createClient<Database>(url, serviceRoleKey, {
    db: { schema },
    global: { fetch: createSupabaseFetch(serviceRoleKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

let _horAdmin: ReturnType<typeof createHorAdminClient> | undefined;
let _horAdminKey = "";

export function horAdmin() {
  const key = `${appSlug()}:${appDbSchema()}`;
  if (!_horAdmin || _horAdminKey !== key) {
    _horAdmin = createHorAdminClient();
    _horAdminKey = key;
  }
  return _horAdmin;
}

/** Cross-app reads that live in public (FIGGO nrg_users). Never used for hor_* . */
export function publicAdmin() {
  const { url, serviceRoleKey } = resolveHorSupabaseEnv();
  return createClient<Database>(url, serviceRoleKey, {
    db: { schema: "public" },
    global: { fetch: createSupabaseFetch(serviceRoleKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export const supabaseAdmin = new Proxy({} as ReturnType<typeof createHorAdminClient>, {
  get(_, prop, receiver) {
    return Reflect.get(horAdmin(), prop, receiver);
  },
});
