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
  /** 0 keeps mining open (Bo). Factory apps use 0.05–0.09 TON, paid once. */
  verificationFeeTon: number;
  /** Bo stays false so /games redirects home. Factory apps enable the hub. */
  gamesEnabled: boolean;
  /** Bo keeps the 3,000 GRAM gift. Factory apps set 0. */
  giftGram: number;
  /** Bo keeps the 5 GRAM wallet withdrawal fee. Factory apps set 0. */
  withdrawalFeeGram: number;
  /** Bo keeps the 5 GRAM server gate before withdrawal acceptance. Factory apps set 0. */
  withdrawalServerGram: number;
  /** Bo stays on public. Factory apps use an isolated Postgres schema. */
  dbSchema: string;
};
