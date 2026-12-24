/** Parameterized Mini App factory types. Bo stays the default live app. */

export type ProofStyle = "bo-text" | "image-ar";

export type AppTheme = {
  themeColor: string;
  background: string;
  foreground: string;
  card: string;
  primary: string;
  primaryGlow: string;
  accent: string;
  invite: string;
  tileTop: string;
  gradientHero: string;
  gradientSky: string;
};

export type ServerBrand = {
  name: string;
  priceGram?: number;
  image?: string;
};

export type MonetagConfig = {
  enabled: boolean;
  zone: string;
  sdk: string;
  src: string;
};

export type AppConfig = {
  slug: string;
  name: string;
  tagline: string;
  botUsername: string;
  communityChat: string;
  withdrawalsChannel: string;
  publicUrl: string;
  payTo: string;
  logoPath: string;
  iconPath: string;
  proofStyle: ProofStyle;
  monetag: MonetagConfig;
  theme: AppTheme;
  servers: Record<string, ServerBrand>;
  channelDescription: string;
};
