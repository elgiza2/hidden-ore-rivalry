export const FROST_SUNRISE_IMAGE_URL = "https://fero-mine.elgizastone.workers.dev/frost-sunrise-2026-12-27.webp";
export const FROST_SUNRISE_URL = "https://t.me/Treoibot?startapp=home";
export const FROST_SUNRISE_BUTTON = "[Mine now #g]";
export const FROST_SUNRISE_CAPTION = [
  "<b>FROST</b>", "",
  "<b>Mine with the sunrise.</b>", "",
  "<b>Start mining, collect often, and invite friends to grow together.</b>", "",
  "<b>The one-time 0.05 GRAM mining start fee applies if not already paid.</b>", "",
  "#p",
].join("\n");
export const FROST_SUNRISE_BROADCAST_ID = "frost-sunrise-2026-12-27";
export const FROST_SUNRISE_BROADCAST_ENABLED = true;
export const FROST_SUNRISE_BROADCAST_SOURCE = "frost_sunrise_broadcast";
export const FROST_SUNRISE_BROADCAST_DONE_SOURCE = "frost_sunrise_broadcast_done";
export const FROST_SUNRISE_BROADCAST_DONE_MEMO = `${FROST_SUNRISE_BROADCAST_ID}:done`;
export const frostSunriseBroadcastMemo = (tgId: number) => `${FROST_SUNRISE_BROADCAST_ID}:${tgId}`;
export const FROST_SUNRISE_COMMUNITY_CHAT = "@oraien";
export const FROST_SUNRISE_COMMUNITY_SOURCE = "frost_sunrise_community";
export const FROST_SUNRISE_COMMUNITY_MEMO = `${FROST_SUNRISE_BROADCAST_ID}:community:oraien`;
