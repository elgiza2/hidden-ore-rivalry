import { FACTORY_APPS, BO_APP } from "./apps";
import type { AppConfig } from "./types";

function readEnv(name: string): string | undefined {
  try {
    const vite = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    if (vite?.[name]) return vite[name];
  } catch {
    /* import.meta.env is unavailable in some test hosts */
  }
  if (typeof process !== "undefined") {
    const v = process.env[name] ?? process.env[`VITE_${name}`];
    if (v) return v;
  }
  return undefined;
}

export function appSlug(): string {
  const raw = (readEnv("APP_SLUG") ?? readEnv("VITE_APP_SLUG") ?? "bo").trim().toLowerCase();
  return FACTORY_APPS[raw] ? raw : "bo";
}

export function getAppConfig(slug = appSlug()): AppConfig {
  const current = appSlug();
  const base = FACTORY_APPS[slug] ?? BO_APP;
  if (slug !== current) return base;
  const bot = (readEnv("BOT_USERNAME") ?? readEnv("VITE_BOT_USERNAME") ?? base.botUsername).replace(
    /^@/,
    "",
  );
  const publicUrl = (
    readEnv("APP_PUBLIC_URL") ??
    readEnv("VITE_APP_PUBLIC_URL") ??
    base.publicUrl
  ).replace(/\/$/, "");
  const community = readEnv("COMMUNITY_CHAT") ?? base.communityChat;
  const envWithdrawals = readEnv("WITHDRAWALS_CHANNEL_URL") ?? readEnv("WITHDRAWALS_CHANNEL_ID");
  const withdrawals =
    envWithdrawals && !/^-?\d+$/.test(envWithdrawals.trim())
      ? envWithdrawals
      : base.withdrawalsChannel;
  const dbSchema = (readEnv("HOR_SUPABASE_SCHEMA") ?? base.dbSchema).trim() || base.dbSchema;
  return {
    ...base,
    botUsername: bot,
    publicUrl,
    communityChat: community,
    withdrawalsChannel: withdrawals,
    dbSchema,
  };
}

export function appDbSchema(slug = appSlug()): string {
  const schema = getAppConfig(slug).dbSchema;
  if (!/^[a-z][a-z0-9_]*$/.test(schema)) throw new Error(`invalid db schema: ${schema}`);
  if (slug !== "bo" && schema === "public")
    throw new Error("factory apps cannot use the public schema");
  return schema;
}

export function miniAppUrl(startapp = "home", slug?: string): string {
  const app = getAppConfig(slug);
  return `https://t.me/${app.botUsername}?startapp=${encodeURIComponent(startapp)}`;
}

export function referralUrl(tgId: string | number, slug?: string): string {
  return miniAppUrl(`ref_${tgId}`, slug);
}

export function payoutMnemonicFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  return (env["WITHDRAWAL_WALLET_MNEMONIC"] ?? env["PAYOUT_WALLET_MNEMONIC"] ?? "").trim();
}
