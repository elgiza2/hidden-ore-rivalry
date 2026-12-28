// Schema-scoped service-role client. Bo stays on public Supabase.
// Factory apps use Cloudflare D1 (env.DB) and never need a Supabase URL.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { appDbSchema, appSlug } from "@/factory/runtime";
import { shouldUseD1 } from "@/factory/db-backend";
import { resolveHorSupabaseEnv } from "@/factory/supabase-env";
import { getD1Binding } from "@/lib/d1-binding.server";
import {
  createD1Admin,
  createEmptyPublicAdmin,
  ensureFactoryD1Schema,
} from "@/lib/d1-client.server";
import { FACTORY_D1_SQL } from "@/lib/d1-schema-sql";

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
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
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

let _horAdmin:
  ReturnType<typeof createHorAdminClient> | ReturnType<typeof createD1Admin> | undefined;
let _horAdminKey = "";

function usingD1() {
  return shouldUseD1({ hasBinding: !!getD1Binding() });
}

export function horAdmin() {
  const d1 = getD1Binding();
  const key = `${appSlug()}:${usingD1() ? "d1" : appDbSchema()}`;
  if (!_horAdmin || _horAdminKey !== key) {
    if (usingD1()) {
      if (!d1) throw new Error("Factory apps require Cloudflare D1 binding DB");
      _horAdmin = createD1Admin(d1, () => ensureFactoryD1Schema(d1, FACTORY_D1_SQL));
    } else {
      _horAdmin = createHorAdminClient();
    }
    _horAdminKey = key;
  }
  return _horAdmin;
}

/** Cross-app reads that live in public (FIGGO nrg_users). Never used for hor_* . */
export function publicAdmin() {
  if (usingD1()) return createEmptyPublicAdmin();
  const { url, serviceRoleKey } = resolveHorSupabaseEnv();
  return createClient<Database>(url, serviceRoleKey, {
    db: { schema: "public" },
    global: { fetch: createSupabaseFetch(serviceRoleKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export const supabaseAdmin = new Proxy({} as ReturnType<typeof horAdmin>, {
  get(_, prop, receiver) {
    return Reflect.get(horAdmin() as object, prop, receiver);
  },
});
