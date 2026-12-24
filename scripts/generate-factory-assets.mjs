import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const APPS = {
  nile: { bg: "#0b3d36", accent: "#7ee0c8", gold: "#d4b15a" },
  sahara: { bg: "#3a1d0b", accent: "#f0c36a", gold: "#c9843a" },
  cedar: { bg: "#12301c", accent: "#7dbe74", gold: "#c4a46a" },
};

const TIERS = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "mega", "boost", "turbo"];

function serverSvg(app, colors, i) {
  const h = 40 + i * 8;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320" viewBox="0 0 240 320">
  <rect width="240" height="320" fill="${colors.bg}"/>
  <rect x="36" y="${280 - h}" width="168" height="${h}" rx="16" fill="${colors.accent}"/>
  <rect x="56" y="${300 - h}" width="128" height="18" rx="6" fill="${colors.gold}"/>
  <text x="120" y="36" text-anchor="middle" font-size="22" font-family="DejaVu Sans, sans-serif" fill="#ffffff">${app} ${TIERS[i]}</text>
</svg>`;
}

const root = path.resolve("public/factory");
for (const [slug, colors] of Object.entries(APPS)) {
  const dir = path.join(root, slug);
  const servers = path.join(dir, "servers");
  await mkdir(servers, { recursive: true });
  for (let i = 0; i < TIERS.length; i++) {
    await writeFile(path.join(servers, `${TIERS[i]}.svg`), serverSvg(slug, colors, i));
  }
  const iconSvg = await sharp(path.join(dir, "icon.svg")).png().toBuffer();
  await writeFile(path.join(dir, "icon.png"), iconSvg);
  await writeFile(path.join(dir, "channel-avatar.png"), iconSvg);
  const avatar = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
  <rect width="640" height="640" fill="${colors.bg}"/>
  <circle cx="320" cy="320" r="220" fill="${colors.accent}"/>
  <text x="320" y="340" text-anchor="middle" font-size="64" font-family="DejaVu Sans, sans-serif" fill="${colors.bg}">${slug.toUpperCase()}</text>
</svg>`;
  await writeFile(path.join(dir, "channel-avatar.svg"), avatar);
  await writeFile(path.join(dir, "channel-avatar.png"), await sharp(Buffer.from(avatar)).png().toBuffer());
}
console.log("factory assets written");
