import type { AppConfig, AppTheme, ServerBrand } from "./types";

export const FACTORY_PAY_TO = "UQA5k2qscmlDz0tYaNMlmhCW5czvc6zMJpB78T4y4GDz9Q5a";

const MONETAG_DAY1 = {
  enabled: true,
  zone: "8586235",
  sdk: "show_8586235",
  src: "//libtl.com/sdk.js",
} as const;

const MONETAG_OFF = { enabled: false, zone: "", sdk: "", src: "" } as const;

const BO_THEME: AppTheme = {
  themeColor: "#0b0c1a",
  background: "oklch(0.13 0.035 274)",
  foreground: "oklch(0.98 0.005 270)",
  card: "oklch(0.2 0.02 272)",
  primary: "oklch(0.63 0.27 334)",
  primaryGlow: "oklch(0.74 0.22 330)",
  accent: "oklch(0.86 0.17 92)",
  invite: "oklch(0.5 0.27 266)",
  tileTop: "oklch(0.43 0.28 266)",
  gradientHero: "linear-gradient(160deg, oklch(0.72 0.25 330) 0%, oklch(0.55 0.26 326) 100%)",
  gradientSky:
    "radial-gradient(120% 60% at 50% 0%, oklch(0.1 0.02 274) 0%, transparent 60%), linear-gradient(180deg, oklch(0.09 0.02 274) 0%, oklch(0.2 0.14 270) 38%, oklch(0.24 0.2 267) 70%, oklch(0.2 0.17 268) 100%)",
};

function servers(
  names: Record<string, string>,
  prices: Partial<Record<string, number>>,
  imageBase: string,
): Record<string, ServerBrand> {
  const out: Record<string, ServerBrand> = {};
  for (const [id, name] of Object.entries(names)) {
    out[id] = {
      name,
      ...(prices[id] != null ? { priceGram: prices[id] } : {}),
      image: `${imageBase}/${id}.svg`,
    };
  }
  return out;
}

const BO_SERVERS: Record<string, ServerBrand> = {
  s0: { name: "سيرفر البداية" },
  s1: { name: "سيرفر سبارك" },
  s2: { name: "سيرفر نوفا" },
  s3: { name: "سيرفر كوانتم" },
  s4: { name: "سيرفر أوميجا" },
  s5: { name: "سيرفر فورتكس" },
  s6: { name: "سيرفر تيتان" },
  s7: { name: "سيرفر إكليبس" },
  s8: { name: "سيرفر إنفينيتي" },
  s9: { name: "سيرفر جينيسيس" },
  mega: { name: "سيرفر ميجا" },
  boost: { name: "سيرفر بوست" },
  turbo: { name: "سيرفر تيربو" },
};

export const BO_APP: AppConfig = {
  slug: "bo",
  name: "Bo",
  tagline: "Mine GRAM with mining servers and withdraw to your wallet.",
  botUsername: "Ceyominibot",
  communityChat: "@oraien",
  withdrawalsChannel: "@bogramio",
  publicUrl: "https://hidden-ore-rivalry.lovable.app",
  payTo: FACTORY_PAY_TO,
  logoPath: "/bo-logo.png",
  iconPath: "/bo-icon.png",
  proofStyle: "bo-text",
  monetag: MONETAG_OFF,
  theme: BO_THEME,
  servers: BO_SERVERS,
  channelDescription:
    "Bo GRAM mining community. Open the Mini App, mine with servers, and follow withdrawals.",
  verificationFeeTon: 0,
  gamesEnabled: false,
  giftGram: 3000,
  withdrawalFeeGram: 5,
  withdrawalServerGram: 5,
  dbSchema: "public",
};

export const NILE_APP: AppConfig = {
  slug: "nile",
  name: "Nile Mine",
  tagline: "Mine GRAM on the Nile: servers, tasks, invites, and wallet withdrawals.",
  botUsername: "OrbitPawsBot",
  communityChat: "@ggrmini",
  withdrawalsChannel: "https://t.me/+woJ49mwdo7oxNDU0",
  publicUrl: "https://nile-mine.elgizanewio.workers.dev",
  payTo: FACTORY_PAY_TO,
  logoPath: "/factory/nile/logo.svg",
  iconPath: "/factory/nile/icon.svg",
  proofStyle: "image-ar",
  monetag: MONETAG_DAY1,
  theme: {
    themeColor: "#06241f",
    background: "oklch(0.16 0.04 175)",
    foreground: "oklch(0.98 0.01 175)",
    card: "oklch(0.22 0.03 175)",
    primary: "oklch(0.72 0.14 175)",
    primaryGlow: "oklch(0.8 0.12 175)",
    accent: "oklch(0.86 0.14 92)",
    invite: "oklch(0.55 0.12 200)",
    tileTop: "oklch(0.42 0.1 175)",
    gradientHero: "linear-gradient(160deg, oklch(0.7 0.13 175) 0%, oklch(0.48 0.1 190) 100%)",
    gradientSky:
      "radial-gradient(120% 60% at 50% 0%, oklch(0.14 0.04 175) 0%, transparent 60%), linear-gradient(180deg, oklch(0.12 0.04 175) 0%, oklch(0.2 0.08 180) 45%, oklch(0.18 0.07 190) 100%)",
  },
  servers: servers(
    {
      s0: "Bank Server",
      s1: "Delta Server",
      s2: "Oasis Server",
      s3: "Cataract Server",
      s4: "Temple Server",
      s5: "Flood Server",
      s6: "Papyrus Server",
      s7: "Falls Server",
      s8: "Valley Server",
      s9: "Source Server",
      mega: "Great Nile Server",
      boost: "Current Server",
      turbo: "Channel Server",
    },
    {
      s1: 0.45,
      s2: 1.8,
      s3: 7.5,
      s4: 28,
      s5: 70,
      s6: 170,
      s7: 430,
      s8: 1050,
      s9: 2650,
      mega: 5,
      boost: 1,
      turbo: 2,
    },
    "/factory/nile/servers",
  ),
  channelDescription:
    "Nile Mine community. Mine GRAM with river servers, invite friends, and follow paid withdrawals.",
  verificationFeeTon: 0.05,
  gamesEnabled: true,
  giftGram: 0,
  withdrawalFeeGram: 0,
  withdrawalServerGram: 0,
  dbSchema: "nile_mine",
};

export const SAHARA_APP: AppConfig = {
  slug: "sahara",
  name: "Sahara Mine",
  tagline: "Mine GRAM across the Sahara: servers, contests, tasks, and withdrawals.",
  botUsername: "Notmineriobot",
  communityChat: "@noveoi",
  withdrawalsChannel: "https://t.me/+GxL2kLV-2VY1MGNk",
  publicUrl: "https://sahara-mine.elgizanewio.workers.dev",
  payTo: FACTORY_PAY_TO,
  logoPath: "/factory/sahara/logo.svg",
  iconPath: "/factory/sahara/icon.svg",
  proofStyle: "image-ar",
  monetag: MONETAG_DAY1,
  theme: {
    themeColor: "#2a1608",
    background: "oklch(0.17 0.04 55)",
    foreground: "oklch(0.98 0.01 80)",
    card: "oklch(0.23 0.035 55)",
    primary: "oklch(0.74 0.16 55)",
    primaryGlow: "oklch(0.82 0.14 60)",
    accent: "oklch(0.88 0.12 85)",
    invite: "oklch(0.58 0.14 40)",
    tileTop: "oklch(0.45 0.12 50)",
    gradientHero: "linear-gradient(160deg, oklch(0.76 0.15 60) 0%, oklch(0.52 0.14 40) 100%)",
    gradientSky:
      "radial-gradient(120% 60% at 50% 0%, oklch(0.16 0.04 55) 0%, transparent 60%), linear-gradient(180deg, oklch(0.13 0.04 50) 0%, oklch(0.24 0.1 55) 45%, oklch(0.2 0.08 40) 100%)",
  },
  servers: servers(
    {
      s0: "Camp Server",
      s1: "Dune Server",
      s2: "Oasis Server",
      s3: "Caravan Server",
      s4: "Mirage Server",
      s5: "Rock Server",
      s6: "Wind Server",
      s7: "Star Server",
      s8: "Horizon Server",
      s9: "Sun Server",
      mega: "Great Sahara Server",
      boost: "Gust Server",
      turbo: "Simoom Server",
    },
    {
      s1: 0.55,
      s2: 2.2,
      s3: 8.5,
      s4: 32,
      s5: 80,
      s6: 190,
      s7: 470,
      s8: 1150,
      s9: 2900,
      mega: 5,
      boost: 1,
      turbo: 2,
    },
    "/factory/sahara/servers",
  ),
  channelDescription:
    "Sahara Mine community. Mine GRAM with desert servers, join contests, and follow paid withdrawals.",
  verificationFeeTon: 0.07,
  gamesEnabled: true,
  giftGram: 0,
  withdrawalFeeGram: 0,
  withdrawalServerGram: 0,
  dbSchema: "sahara_mine",
};

export const CEDAR_APP: AppConfig = {
  slug: "cedar",
  name: "Cedar Mine",
  tagline: "Mine GRAM in the cedar highlands: servers, tasks, referrals, and withdrawals.",
  botUsername: "Adeyappbot",
  communityChat: "@adeyiio",
  withdrawalsChannel: "https://t.me/+cF1UGs-IqyNkNzhk",
  publicUrl: "https://cedar-mine.elgizanewio.workers.dev",
  payTo: FACTORY_PAY_TO,
  logoPath: "/factory/cedar/logo.svg",
  iconPath: "/factory/cedar/icon.svg",
  proofStyle: "image-ar",
  monetag: MONETAG_DAY1,
  theme: {
    themeColor: "#0c1a10",
    background: "oklch(0.15 0.035 145)",
    foreground: "oklch(0.98 0.01 145)",
    card: "oklch(0.21 0.03 145)",
    primary: "oklch(0.7 0.15 145)",
    primaryGlow: "oklch(0.78 0.13 145)",
    accent: "oklch(0.86 0.13 95)",
    invite: "oklch(0.52 0.12 160)",
    tileTop: "oklch(0.4 0.1 145)",
    gradientHero: "linear-gradient(160deg, oklch(0.68 0.14 145) 0%, oklch(0.46 0.11 155) 100%)",
    gradientSky:
      "radial-gradient(120% 60% at 50% 0%, oklch(0.13 0.03 145) 0%, transparent 60%), linear-gradient(180deg, oklch(0.11 0.03 145) 0%, oklch(0.2 0.07 150) 45%, oklch(0.17 0.06 160) 100%)",
  },
  servers: servers(
    {
      s0: "Seedling Server",
      s1: "Branch Server",
      s2: "Trunk Server",
      s3: "Shade Server",
      s4: "Slope Server",
      s5: "Peak Server",
      s6: "Forest Server",
      s7: "Ancient Cedar Server",
      s8: "Mountain Server",
      s9: "Eternal Server",
      mega: "Great Cedar Server",
      boost: "Sap Server",
      turbo: "High Wind Server",
    },
    {
      s1: 0.5,
      s2: 2.0,
      s3: 8.0,
      s4: 30,
      s5: 75,
      s6: 180,
      s7: 450,
      s8: 1100,
      s9: 2800,
      mega: 5,
      boost: 1,
      turbo: 2,
    },
    "/factory/cedar/servers",
  ),
  channelDescription:
    "Cedar Mine community. Mine GRAM with highland servers, finish tasks, and follow paid withdrawals.",
  verificationFeeTon: 0.09,
  gamesEnabled: true,
  giftGram: 0,
  withdrawalFeeGram: 0,
  withdrawalServerGram: 0,
  dbSchema: "cedar_mine",
};

export const FACTORY_APPS: Record<string, AppConfig> = {
  bo: BO_APP,
  nile: NILE_APP,
  sahara: SAHARA_APP,
  cedar: CEDAR_APP,
};

export const DAY1_SLUGS = ["nile", "sahara", "cedar"] as const;
