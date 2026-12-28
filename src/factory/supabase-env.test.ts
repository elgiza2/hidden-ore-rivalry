import { describe, expect, it } from "vitest";
import { resolveHorSupabaseEnv } from "./supabase-env";

describe("factory supabase env", () => {
  it("lets Bo fall back to SUPABASE_*", () => {
    const env = resolveHorSupabaseEnv(
      { SUPABASE_URL: "https://bo.example", SUPABASE_SERVICE_ROLE_KEY: "bo-role" },
      "bo",
    );
    expect(env.url).toBe("https://bo.example");
  });
  it("refuses factory fallback to Bo SUPABASE_URL", () => {
    expect(() =>
      resolveHorSupabaseEnv(
        {
          SUPABASE_URL: "https://lxgeetlobyhhytzndpct.supabase.co",
          SUPABASE_PUBLISHABLE_KEY: "bo-pub",
          SUPABASE_SERVICE_ROLE_KEY: "bo-role",
        },
        "nile",
      ),
    ).toThrow(/HOR_SUPABASE_URL/);
  });
  it("accepts factory HOR_SUPABASE_* only", () => {
    const env = resolveHorSupabaseEnv(
      {
        HOR_SUPABASE_URL: "https://apps1.example",
        HOR_SUPABASE_PUBLISHABLE_KEY: "pub",
        HOR_SUPABASE_SERVICE_ROLE_KEY: "role",
        SUPABASE_URL: "https://lxgeetlobyhhytzndpct.supabase.co",
      },
      "nile",
    );
    expect(env.url).toBe("https://apps1.example");
  });
});
