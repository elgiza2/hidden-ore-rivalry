import { isBoApp } from "./economy";
import { tFor } from "@/lib/i18n";

/** Bo keeps Arabic source copy. Factory apps render English only. */
export function uiText(source: string): string {
  if (isBoApp()) return source;
  return tFor(source, "en");
}

export function appPageTitle(boTitle: string, englishTitle: string): string {
  return isBoApp() ? boTitle : englishTitle;
}

export function appPageDescription(boDescription: string, englishDescription: string): string {
  return isBoApp() ? boDescription : englishDescription;
}
