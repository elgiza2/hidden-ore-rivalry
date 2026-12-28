import type { AppTheme } from "./types";

const VAR_MAP: Record<keyof AppTheme, string | null> = {
  themeColor: null,
  background: "--background",
  foreground: "--foreground",
  card: "--card",
  primary: "--primary",
  primaryGlow: "--primary-glow",
  accent: "--accent",
  invite: "--invite",
  tileTop: "--tile-top",
  gradientHero: "--gradient-hero",
  gradientSky: "--gradient-sky",
};

/** Recolor CSS variables only. Layout, spacing, and flows stay unchanged. */
export function applyAppTheme(theme: AppTheme, root: HTMLElement = document.documentElement): void {
  for (const [key, cssVar] of Object.entries(VAR_MAP) as [keyof AppTheme, string | null][]) {
    if (!cssVar) continue;
    root.style.setProperty(cssVar, theme[key]);
  }
  root.style.setProperty("--primary-foreground", theme.foreground);
  root.style.setProperty("--ring", theme.primary);
  root.style.setProperty("--gradient-premium", theme.gradientHero);
  root.style.setProperty("--gradient-roll", theme.gradientHero);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme.themeColor);
}
