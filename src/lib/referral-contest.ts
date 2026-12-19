// Bo referral contest (Hamza 2026-12-19): pure rules + announcement copy,
// shared by the leaderboard UI and the server. One 2-day window from
// activation; the top referrer by verified + active referrals inside the
// window wins 100 GRAM; a tie at the top splits the prize equally.
//
// A referral counts only when ALL of these hold (anti-fraud):
// - the invitee's ref_by is the referrer (never self-referral, never a
//   referral loop where the two accounts invited each other);
// - the invitee PAID verification (verified=true) with verified_at inside
//   the window [starts_at, ends_at) — fake signups earn nothing;
// - the invitee was ACTIVE inside the window beyond paying: a mining
//   claim, a clicked ad, a completed task or another real payment
//   (activity evidence is gathered server-side and passed in);
// - neither the invitee nor the referrer is banned;
// - the invitee does not share a linked wallet with the referrer or with
//   any other account (shared-wallet farms count zero), and each invitee
//   is counted at most once (dedupe by tg_id).
//
// The prize is an OWNER-FUNDED liability, never pool money, and it is
// never auto-paid: see referral-contest.server.ts for the approval flow.
import { REFERRAL_CONTEST_PRIZE_GRAM, REFERRAL_CONTEST_WINDOW_MS, round } from "./hor-economy";

export const REFERRAL_CONTEST_KEY = "bo-referral-contest-100-v1";
export const REFERRAL_CONTEST_COMMUNITY_CHAT = "@oraien";
export const REFERRAL_CONTEST_BUTTON = "[Invite friends #g]";
export const REFERRAL_CONTEST_RESULT_BUTTON = "[Open Bo #g]";
export const REFERRAL_CONTEST_URL = "https://t.me/Ceyominibot?startapp=contests";

/** Window end for a contest activated at `startsAt` (exactly 2 days). */
export const referralContestEndsAt = (startsAt: string | number): string =>
  new Date(new Date(startsAt).getTime() + REFERRAL_CONTEST_WINDOW_MS).toISOString();

export type ReferralContestUser = {
  tg_id: number | string;
  ref_by?: number | string | null;
  username?: string | null;
  first_name?: string | null;
  photo_url?: string | null;
  verified?: boolean | null;
  verified_at?: string | null;
  wallet_address?: string | null;
  is_banned?: boolean | null;
  banned?: boolean | null;
  created_at?: string | null;
  mining_from?: string | null;
  ads_watched?: number | null;
  last_ad_at?: string | null;
};

const isBanned = (u: ReferralContestUser) => !!(u.is_banned || u.banned);
const normWallet = (w: string | null | undefined) => (w ?? "").trim().toLowerCase() || null;
const time = (s: string | null | undefined) => (s ? new Date(s).getTime() : NaN);

/** Active inside the window: server-gathered evidence (clicked ad, task
 *  claim, non-verification payment) OR a mining claim (mining_from moved
 *  past the verification moment) OR a clicked ad timestamp in-window. */
function activeInWindow(u: ReferralContestUser, startsMs: number, endsMs: number, activityIds: ReadonlySet<number>): boolean {
  if (activityIds.has(Number(u.tg_id))) return true;
  const miningFrom = time(u.mining_from);
  const verifiedAt = time(u.verified_at);
  if (miningFrom >= startsMs && miningFrom < endsMs && miningFrom > verifiedAt + 60_000) return true;
  const lastAd = time(u.last_ad_at);
  if (lastAd >= startsMs && lastAd < endsMs && Number(u.ads_watched ?? 0) > 0) return true;
  return false;
}

export type ReferralContestBoardRow = { tg: number; score: number; firstAt: string; lastAt: string };

/** Leaderboard for the window, best first. Pure: the server passes every
 *  hor_users row (wallet addresses already normalized to one form) plus
 *  the set of tg_ids with in-window activity evidence. */
export function referralContestBoard(
  users: readonly ReferralContestUser[],
  startsAt: string,
  endsAt: string,
  activityIds: Iterable<number | string> = [],
): ReferralContestBoardRow[] {
  const startsMs = new Date(startsAt).getTime();
  const endsMs = new Date(endsAt).getTime();
  const activity = new Set([...activityIds].map(Number).filter(Boolean));

  // Dedupe by tg_id: a duplicated row can never double-count a referral.
  const byId = new Map<number, ReferralContestUser>();
  for (const u of users) {
    const id = Number(u.tg_id);
    if (id && !byId.has(id)) byId.set(id, u);
  }
  // Linked-wallet sharing across ALL accounts (not just invitees).
  const walletCounts = new Map<string, number>();
  for (const u of byId.values()) {
    const w = normWallet(u.wallet_address);
    if (w) walletCounts.set(w, (walletCounts.get(w) ?? 0) + 1);
  }

  const score = new Map<number, ReferralContestBoardRow>();
  for (const invitee of byId.values()) {
    const tg = Number(invitee.tg_id);
    const ref = Number(invitee.ref_by ?? 0);
    if (!ref || ref === tg) continue; // no referrer / self-referral
    const referrer = byId.get(ref);
    if (!referrer) continue; // referrer account does not exist
    if (isBanned(invitee) || isBanned(referrer)) continue;
    if (Number(referrer.ref_by ?? 0) === tg) continue; // referral loop
    if (!invitee.verified) continue; // verified only: activation paid
    const verifiedAt = time(invitee.verified_at);
    if (!(verifiedAt >= startsMs && verifiedAt < endsMs)) continue;
    // Fake/inconsistent timestamps: verified long before the account existed.
    const createdAt = time(invitee.created_at);
    if (Number.isFinite(createdAt) && verifiedAt < createdAt - 60_000) continue;
    if (!activeInWindow(invitee, startsMs, endsMs, activity)) continue;
    const wallet = normWallet(invitee.wallet_address);
    if (wallet) {
      if (wallet === normWallet(referrer.wallet_address)) continue; // shared with referrer
      if ((walletCounts.get(wallet) ?? 0) > 1) continue; // shared with anyone
    }
    const at = new Date(verifiedAt).toISOString();
    const row = score.get(ref) ?? { tg: ref, score: 0, firstAt: at, lastAt: at };
    row.score += 1;
    if (at < row.firstAt) row.firstAt = at;
    if (at > row.lastAt) row.lastAt = at;
    score.set(ref, row);
  }
  return [...score.values()].sort(
    (a, b) => b.score - a.score || a.firstAt.localeCompare(b.firstAt) || a.tg - b.tg,
  );
}

export type ReferralContestWinner = { tg: number; score: number; amountGram: number };

/** Winners: everyone tied at the top score (>0), splitting the prize
 *  equally. Shares are floored to the 6-decimal balance precision so the
 *  total paid can never exceed the prize (a sub-micro remainder per
 *  winner simply stays with the owner). No referrals = no winner. */
export function referralContestWinners(
  board: readonly ReferralContestBoardRow[],
  prizeGram: number = REFERRAL_CONTEST_PRIZE_GRAM,
): ReferralContestWinner[] {
  const top = board[0]?.score ?? 0;
  if (!(top > 0)) return [];
  const tied = board.filter((b) => b.score === top);
  const each = Math.floor((prizeGram * 1e6) / tied.length) / 1e6;
  return tied.map((b) => ({ tg: b.tg, score: b.score, amountGram: each }));
}

/** Equal split of the prize among `n` tied winners (0 when n < 1). */
export const referralContestShare = (n: number, prizeGram: number = REFERRAL_CONTEST_PRIZE_GRAM): number =>
  n >= 1 ? Math.floor((prizeGram * 1e6) / Math.trunc(n)) / 1e6 : 0;

export type ReferralContestPayoutPlan = {
  payable: { tg: number; amountGram: number; wallet: string }[];
  awaitingWallet: number[];
  totalNeededGram: number;
  canPay: boolean;
  reason: string | null;
};

/** Payout gate, checked BEFORE any send: the owner-funded payout wallet
 *  must cover every payable winner plus one network fee per send, or
 *  nobody is paid (never a partial/unfunded auto-pay). Winners without a
 *  linked wallet wait; they do not block the others. */
export function referralContestPayoutPlan(
  winners: readonly { tg: number; amountGram: number; wallet: string | null }[],
  payoutWalletBalanceGram: number,
  feePerSendGram: number,
): ReferralContestPayoutPlan {
  const payable = winners
    .filter((w) => !!w.wallet && w.amountGram > 0)
    .map((w) => ({ tg: w.tg, amountGram: round(w.amountGram), wallet: w.wallet as string }));
  const awaitingWallet = winners.filter((w) => !w.wallet).map((w) => w.tg);
  const totalNeededGram = round(
    payable.reduce((a, w) => a + w.amountGram, 0) + payable.length * feePerSendGram,
  );
  const canPay = payable.length > 0 && round(payoutWalletBalanceGram) >= totalNeededGram;
  return {
    payable,
    awaitingWallet,
    totalNeededGram,
    canPay,
    reason: payable.length === 0
      ? "no winner has a linked wallet yet"
      : canPay
        ? null
        : `payout wallet underfunded: balance ${round(payoutWalletBalanceGram)} GRAM < needed ${totalNeededGram} GRAM (owner-funded prize, fund the wallet then approve again)`,
  };
}

// --- Announcement copy: spaced, bold, no emoji, no raw link and no bot
// username in the text; the link lives only on the inline button. ---

const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

/** "2026-12-21 13:02 UTC" — unambiguous for a global audience. */
export function referralContestEndLabel(endsAt: string): string {
  const d = new Date(endsAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function referralContestLaunchText(endsAt: string): string {
  return [
    "<b>Referral Contest</b>",
    "",
    "<b>Win 100 GRAM</b>",
    "",
    "Invite your friends to Bo.",
    "",
    "The top referrer in the next <b>2 days</b> wins.",
    "",
    "A referral counts when your friend",
    "<b>pays verification and stays active</b> in Bo.",
    "",
    "Tied at the top?",
    "The prize is split equally.",
    "",
    `<b>Ends ${referralContestEndLabel(endsAt)}</b>`,
    "",
    "Start inviting with the button below.",
  ].join("\n");
}

export function referralContestResultText(
  winners: readonly { name: string; score: number; amountGram: number }[],
): string {
  if (!winners.length) {
    return [
      "<b>Referral Contest — Result</b>",
      "",
      "The contest has ended.",
      "",
      "No verified and active referrals",
      "were counted, so there is no winner.",
      "",
      "Thank you to everyone who invited friends.",
    ].join("\n");
  }
  const lines = [
    "<b>Referral Contest — Result</b>",
    "",
    winners.length === 1 ? "<b>We have a winner</b>" : "<b>We have tied winners</b>",
    "",
  ];
  for (const w of winners) {
    lines.push(`<b>${esc(w.name)}</b>`, `${w.score} verified and active referrals`, `<b>${w.amountGram} GRAM</b>`, "");
  }
  lines.push(
    winners.length === 1
      ? "The prize is paid after owner approval."
      : "The prize is split equally and paid after owner approval.",
    "",
    "Thank you to everyone who invited friends.",
  );
  return lines.join("\n");
}

/** Owner DM at close: flags the owner-funded liability and asks for the
 *  explicit approval that must happen before any payout send. */
export function referralContestOwnerText(
  winners: readonly { name: string; score: number; amountGram: number }[],
): string {
  if (!winners.length) {
    return [
      "<b>Bo referral contest ended</b>",
      "",
      "No winner: no verified and active referrals counted.",
      "",
      "<b>No payout is owed.</b>",
    ].join("\n");
  }
  const total = round(winners.reduce((a, w) => a + w.amountGram, 0));
  const lines = [
    "<b>Bo referral contest ended</b>",
    "",
    ...winners.flatMap((w) => [`<b>${esc(w.name)}</b> — ${w.score} referrals — <b>${w.amountGram} GRAM</b>`]),
    "",
    `<b>Owner-funded liability: ${total} GRAM</b>`,
    "This prize is not paid from the payout pool.",
    "",
    "Fund the payout wallet first,",
    "then approve the payout with the button below.",
    "",
    "<b>Nothing is sent before your approval.</b>",
  ];
  return lines.join("\n");
}

export const referralContestWinnerWalletText = (amountGram: number): string =>
  [
    "<b>You won the Bo referral contest</b>",
    "",
    `<b>${amountGram} GRAM</b>`,
    "",
    "Link your wallet in Bo",
    "so the prize can be sent to you.",
  ].join("\n");

// --- Dedupe identities. Markers live in hor_referral_contest_announcements
// (unique memo), claimed BEFORE sending (at-most-once), same house pattern
// as the Miner Pass announcement. ---
export const referralContestLaunchCommunityMemo = `${REFERRAL_CONTEST_KEY}:launch:community:oraien`;
export const referralContestLaunchBroadcastMemo = (tgId: number) => `${REFERRAL_CONTEST_KEY}:launch:${tgId}`;
export const referralContestLaunchDoneMemo = `${REFERRAL_CONTEST_KEY}:launch:done`;
export const referralContestResultCommunityMemo = `${REFERRAL_CONTEST_KEY}:result:community:oraien`;
export const referralContestResultBroadcastMemo = (tgId: number) => `${REFERRAL_CONTEST_KEY}:result:${tgId}`;
export const referralContestResultDoneMemo = `${REFERRAL_CONTEST_KEY}:result:done`;
export const referralContestOwnerNoticeMemo = `${REFERRAL_CONTEST_KEY}:owner:result`;
export const referralContestWinnerWalletMemo = (winnerId: string) => `${REFERRAL_CONTEST_KEY}:winner-wallet:${winnerId}`;

/** Recipients still needing a broadcast: slice minus already-marked,
 *  order preserved, duplicates collapsed. */
export function referralContestRecipientsToSend(ids: number[], alreadyMarked: Iterable<number>): number[] {
  const marked = new Set(alreadyMarked);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of ids) {
    if (!id || marked.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Auto-tick pacing, same as the Miner Pass announcement: at most 100
 *  users per health-tick hit, groups of 10 started >=400ms apart
 *  (<=25 messages/second, under Telegram's ~30/second broadcast limit). */
export const REFERRAL_CONTEST_AUTO_BATCH_SIZE = 100;
export const REFERRAL_CONTEST_AUTO_GROUP_SIZE = 10;
export const REFERRAL_CONTEST_AUTO_GROUP_INTERVAL_MS = 400;

export type ReferralContestBatchPlan = {
  batch: number[];
  total: number;
  alreadyMarked: number;
  remainingBefore: number;
  remaining: number;
  done: boolean;
};

export function referralContestBatchPlan(
  allIds: number[],
  markedIds: Iterable<number>,
  batchSize: number = REFERRAL_CONTEST_AUTO_BATCH_SIZE,
): ReferralContestBatchPlan {
  const total = new Set(allIds.filter(Boolean)).size;
  const unmarked = referralContestRecipientsToSend(allIds, markedIds);
  const batch = unmarked.slice(0, Math.max(0, Math.floor(batchSize)));
  const remaining = unmarked.length - batch.length;
  return {
    batch,
    total,
    alreadyMarked: total - unmarked.length,
    remainingBefore: unmarked.length,
    remaining,
    done: remaining === 0,
  };
}
