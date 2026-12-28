export const FERO_MINING_IMAGE_URL = "https://fero-mine.elgizastone.workers.dev/boo-start.jpg";
export const FERO_MINING_URL = "https://t.me/Treoibot?startapp=home";
export const FERO_MINING_BUTTON = "[Mine now #g]";
export const FERO_MINING_CAPTION = [
  "<b>Your Fero miner is waiting</b>", "",
  "<b>Open Fero, start mining GRAM, collect your balance, and invite your friends.</b>", "",
  "<b>Enter now and keep your miner active.</b>", "",
  "#p",
].join("\n");
export const FERO_MINING_BROADCAST_ID = "fero-mining-2026-12-26";
export const FERO_MINING_BROADCAST_SOURCE = "fero_mining_broadcast";
export const FERO_MINING_BROADCAST_DONE_SOURCE = "fero_mining_broadcast_done";
export const FERO_MINING_BROADCAST_DONE_MEMO = `${FERO_MINING_BROADCAST_ID}:done`;
export const feroMiningBroadcastMemo = (tgId: number) => `${FERO_MINING_BROADCAST_ID}:${tgId}`;
export const FERO_MINING_COMMUNITY_CHAT = "@oraien";
export const FERO_MINING_COMMUNITY_SOURCE = "fero_mining_community";
export const FERO_MINING_COMMUNITY_MEMO = `${FERO_MINING_BROADCAST_ID}:community:oraien`;
