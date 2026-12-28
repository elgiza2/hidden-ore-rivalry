export const FERO_PACKS_IMAGE_URL = "https://fero-mine.elgizastone.workers.dev/fero-packs-2026-12-26.webp";
export const FERO_PACKS_URL = "https://t.me/Treoibot?startapp=servers";
export const FERO_PACKS_BUTTON = "[Open app #g]";
export const FERO_PACKS_CAPTION = [
  "<b>New Fero Packs are live</b>", "",
  "<b>0.1 GRAM mines 0.21 GRAM in 30 days</b>",
  "<b>0.25 GRAM mines 0.55 GRAM</b>",
  "<b>0.5 GRAM mines 1.05 GRAM</b>",
  "<b>1 GRAM mines 2.25 GRAM</b>",
  "<b>2 GRAM mines 4.8 GRAM</b>",
  "<b>5 GRAM mines 13.5 GRAM</b>",
  "<b>10 GRAM mines 30 GRAM</b>",
  "<b>25 GRAM mines 80 GRAM</b>", "",
  "<b>One pack per account. Mining totals are balance accrued with regular collecting. Withdrawals depend on the funded payout pool and review rules. The one-time 0.05 GRAM mining start fee is separate if not already paid.</b>", "",
  "#p",
].join("\n");
export const FERO_PACKS_BROADCAST_ID = "fero-packs-2026-12-26b";
/** Held until Hamza approves the post image (2026-12-26): publishing the
 *  app must not auto-send the user broadcast or community post. Flip to
 *  true only on his go, then redeploy; cron tick sends both, deduped. */
export const FERO_PACKS_BROADCAST_ENABLED = true;
export const FERO_PACKS_BROADCAST_SOURCE = "fero_packs_broadcast";
export const FERO_PACKS_BROADCAST_DONE_SOURCE = "fero_packs_broadcast_done";
export const FERO_PACKS_BROADCAST_DONE_MEMO = `${FERO_PACKS_BROADCAST_ID}:done`;
export const feroPacksBroadcastMemo = (tgId: number) => `${FERO_PACKS_BROADCAST_ID}:${tgId}`;
export const FERO_PACKS_COMMUNITY_CHAT = "@oraien";
export const FERO_PACKS_COMMUNITY_SOURCE = "fero_packs_community";
export const FERO_PACKS_COMMUNITY_MEMO = `${FERO_PACKS_BROADCAST_ID}:community:oraien`;
