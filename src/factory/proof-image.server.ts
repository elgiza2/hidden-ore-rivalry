import { withdrawalProofSvg } from "./proof-image";
import type { AppConfig } from "./types";

/** Rasterize the proof SVG to PNG. Server-only: sharp stays out of the browser bundle. */
export async function withdrawalProofPng(who: string, app: AppConfig): Promise<Buffer> {
  const svg = withdrawalProofSvg(who, app);
  const sharp = (await import("sharp")).default;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
