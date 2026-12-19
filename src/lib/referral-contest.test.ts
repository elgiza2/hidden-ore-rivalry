import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { REFERRAL_CONTEST_DAYS, REFERRAL_CONTEST_PRIZE_GRAM } from "./hor-economy";
import {
  REFERRAL_CONTEST_BUTTON,
  REFERRAL_CONTEST_COMMUNITY_CHAT,
  REFERRAL_CONTEST_RESULT_BUTTON,
  REFERRAL_CONTEST_URL,
  referralContestBatchPlan,
  referralContestBoard,
  referralContestEndsAt,
  referralContestLaunchBroadcastMemo,
  referralContestLaunchCommunityMemo,
  referralContestLaunchText,
  referralContestOwnerText,
  referralContestPayoutPlan,
  referralContestRecipientsToSend,
  referralContestResultText,
  referralContestShare,
  referralContestWinners,
  type ReferralContestUser,
} from "./referral-contest";
import { parseButtonDef } from "./tg-buttons";

const START = "2026-12-19T12:00:00.000Z";
const END = referralContestEndsAt(START);
const IN = "2026-12-20T12:00:00.000Z";

const user = (patch: Partial<ReferralContestUser> & { tg_id: number }): ReferralContestUser => ({
  ref_by: null,
  verified: true,
  verified_at: IN,
  created_at: "2026-12-19T13:00:00.000Z",
  wallet_address: null,
  ...patch,
});
/** A counted referral: verified in-window + activity evidence. */
const referral = (tg: number, ref: number, patch: Partial<ReferralContestUser> = {}) =>
  user({ ...patch, tg_id: tg, ref_by: ref });

describe("referral contest window and prize", () => {
  it("is 100 GRAM over exactly 2 days from activation", () => {
    expect(REFERRAL_CONTEST_PRIZE_GRAM).toBe(100);
    expect(REFERRAL_CONTEST_DAYS).toBe(2);
    expect(END).toBe("2026-12-21T12:00:00.000Z");
  });

  it("counts verified_at at the start, never at/after the end", () => {
    const users = [
      user({ tg_id: 1 }),
      referral(2, 1, { verified_at: START, created_at: START }),
      referral(3, 1, { verified_at: END }),
      referral(4, 1, { verified_at: "2026-12-19T11:59:59.000Z", created_at: "2026-12-19T11:00:00.000Z" }),
    ];
    const board = referralContestBoard(users, START, END, [2, 3, 4]);
    expect(board).toEqual([{ tg: 1, score: 1, firstAt: START, lastAt: START }]);
  });
});

describe("referral contest anti-fraud", () => {
  it("counts only verified + active referrals", () => {
    const users = [
      user({ tg_id: 1 }),
      referral(2, 1), // verified + active (evidence set)
      referral(3, 1, { verified: false, verified_at: null }), // unverified
      referral(4, 1), // verified but no activity anywhere
      referral(5, 1, { mining_from: "2026-12-20T13:00:00.000Z" }), // mining claim after verification
      referral(6, 1, { ads_watched: 3, last_ad_at: "2026-12-20T14:00:00.000Z" }), // clicked ad
      referral(7, 1, { mining_from: IN }), // mining_from == verified_at: no claim yet
    ];
    const board = referralContestBoard(users, START, END, [2, 3]);
    expect(board[0]).toMatchObject({ tg: 1, score: 3 });
  });

  it("excludes banned, self, loop, missing-referrer and fake-timestamp referrals", () => {
    const users = [
      user({ tg_id: 1 }),
      user({ tg_id: 10, is_banned: true }),
      referral(2, 1, { is_banned: true }), // banned invitee
      referral(3, 10), // banned referrer
      referral(4, 4), // self-referral
      user({ tg_id: 5, ref_by: 6 }),
      referral(6, 5), // referral loop 5 <-> 6
      referral(7, 999), // referrer does not exist
      referral(8, 1, { created_at: "2026-12-21T00:00:00.000Z" }), // verified before account existed
      referral(9, 1), // the one real referral
    ];
    const board = referralContestBoard(users, START, END, [2, 3, 4, 5, 6, 7, 8, 9]);
    expect(board).toEqual([{ tg: 1, score: 1, firstAt: IN, lastAt: IN }]);
  });

  it("excludes shared-wallet referrals and dedupes invitees", () => {
    const users = [
      user({ tg_id: 1, wallet_address: "EQreferrer" }),
      referral(2, 1, { wallet_address: "eqREFERRER" }), // shares referrer wallet (case-insensitive)
      referral(3, 1, { wallet_address: "EQshared" }),
      referral(4, 1, { wallet_address: "EQshared" }), // two invitees, one wallet: both zero
      referral(5, 1, { wallet_address: "EQunique" }),
      referral(5, 1, { wallet_address: "EQunique" }), // duplicate row: counted once
      referral(6, 1), // no linked wallet: still counts when verified + active
      user({ tg_id: 7, wallet_address: "EQthird" }),
      referral(8, 1, { wallet_address: "EQthird" }), // shares with a third account
    ];
    const board = referralContestBoard(users, START, END, [2, 3, 4, 5, 6, 8]);
    expect(board[0]).toMatchObject({ tg: 1, score: 2 });
  });

  it("ranks by score, then earliest first counted referral", () => {
    const users = [
      user({ tg_id: 1 }), user({ tg_id: 2 }),
      referral(11, 1, { verified_at: "2026-12-20T10:00:00.000Z" }),
      referral(12, 2, { verified_at: "2026-12-20T09:00:00.000Z" }),
      referral(13, 2, { verified_at: "2026-12-20T11:00:00.000Z" }),
    ];
    const board = referralContestBoard(users, START, END, [11, 12, 13]);
    expect(board.map((b) => [b.tg, b.score])).toEqual([[2, 2], [1, 1]]);
  });
});

describe("referral contest winners and tie split", () => {
  const row = (tg: number, score: number) => ({ tg, score, firstAt: IN, lastAt: IN });

  it("single top referrer wins the full 100 GRAM", () => {
    expect(referralContestWinners([row(1, 5), row(2, 3)])).toEqual([
      { tg: 1, score: 5, amountGram: 100 },
    ]);
  });

  it("ties at the top split equally and never overpay the prize", () => {
    const two = referralContestWinners([row(1, 5), row(2, 5), row(3, 1)]);
    expect(two.map((w) => w.amountGram)).toEqual([50, 50]);
    const three = referralContestWinners([row(1, 5), row(2, 5), row(3, 5)]);
    expect(three.map((w) => w.amountGram)).toEqual([33.333333, 33.333333, 33.333333]);
    expect(three.reduce((a, w) => a + w.amountGram, 0)).toBeLessThanOrEqual(100);
    expect(referralContestShare(4)).toBe(25);
    expect(referralContestShare(0)).toBe(0);
  });

  it("no counted referrals means no winner and no payout owed", () => {
    expect(referralContestWinners([])).toEqual([]);
    expect(referralContestWinners([row(1, 0)])).toEqual([]);
  });
});

describe("referral contest payout gate (owner-funded, never unfunded)", () => {
  it("blocks every send when the wallet cannot cover all winners + fees", () => {
    const plan = referralContestPayoutPlan(
      [
        { tg: 1, amountGram: 50, wallet: "EQa" },
        { tg: 2, amountGram: 50, wallet: "EQb" },
      ],
      60,
      0.002,
    );
    expect(plan.canPay).toBe(false);
    expect(plan.totalNeededGram).toBe(100.004);
    expect(plan.reason).toContain("underfunded");
    expect(plan.reason).toContain("owner-funded");
  });

  it("pays only with full cover; wallet-less winners wait without blocking", () => {
    const plan = referralContestPayoutPlan(
      [
        { tg: 1, amountGram: 50, wallet: "EQa" },
        { tg: 2, amountGram: 50, wallet: null },
      ],
      50.002,
      0.002,
    );
    expect(plan.canPay).toBe(true);
    expect(plan.payable.map((p) => p.tg)).toEqual([1]);
    expect(plan.awaitingWallet).toEqual([2]);
  });

  it("nobody payable means no send", () => {
    const plan = referralContestPayoutPlan([{ tg: 1, amountGram: 100, wallet: null }], 1000, 0.002);
    expect(plan.canPay).toBe(false);
    expect(plan.reason).toContain("no winner has a linked wallet");
  });
});

describe("referral contest announcement copy", () => {
  it("launch copy is clean: bold, spaced, no emoji, no raw link or bot username", () => {
    const text = referralContestLaunchText(END);
    expect(text).toContain("<b>Referral Contest</b>");
    expect(text).toContain("<b>Win 100 GRAM</b>");
    expect(text).toContain("<b>2 days</b>");
    expect(text).toContain("pays verification and stays active");
    expect(text).toContain("split equally");
    expect(text).toContain("<b>Ends 2026-12-21 12:00 UTC</b>");
    expect(text).not.toMatch(/https?:|t\.me|@/);
    expect(text + REFERRAL_CONTEST_BUTTON).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(parseButtonDef(REFERRAL_CONTEST_BUTTON)).toEqual({ text: "Invite friends", style: "success" });
    expect(parseButtonDef(REFERRAL_CONTEST_RESULT_BUTTON)).toEqual({ text: "Open Bo", style: "success" });
    expect(REFERRAL_CONTEST_URL).toBe("https://t.me/Ceyominibot?startapp=contests");
    expect(REFERRAL_CONTEST_COMMUNITY_CHAT).toBe("@oraien");
  });

  it("result copy names winners, escapes HTML, and covers the no-winner case", () => {
    const tied = referralContestResultText([
      { name: "<b>Evil</b>", score: 5, amountGram: 50 },
      { name: "Sara", score: 5, amountGram: 50 },
    ]);
    expect(tied).toContain("<b>We have tied winners</b>");
    expect(tied).toContain("&lt;b&gt;Evil&lt;/b&gt;");
    expect(tied).toContain("<b>50 GRAM</b>");
    expect(tied).toContain("split equally and paid after owner approval");
    expect(tied).not.toMatch(/https?:|t\.me/);
    expect(tied).not.toMatch(/\p{Extended_Pictographic}/u);

    const none = referralContestResultText([]);
    expect(none).toContain("there is no winner");
    expect(none).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("owner notice flags the owner-funded liability and the approval gate", () => {
    const text = referralContestOwnerText([{ name: "Sara", score: 5, amountGram: 100 }]);
    expect(text).toContain("<b>Owner-funded liability: 100 GRAM</b>");
    expect(text).toContain("not paid from the payout pool");
    expect(text).toContain("<b>Nothing is sent before your approval.</b>");
    expect(referralContestOwnerText([])).toContain("<b>No payout is owed.</b>");
  });

  it("dedupes recipients and plans batches without repeats", () => {
    expect(referralContestRecipientsToSend([1, 2, 2, 3, 0], [2])).toEqual([1, 3]);
    const plan = referralContestBatchPlan([1, 2, 3, 4, 5], [1, 2], 2);
    expect(plan).toMatchObject({ batch: [3, 4], total: 5, alreadyMarked: 2, remaining: 1, done: false });
    expect(referralContestBatchPlan([1, 2], [1, 2]).done).toBe(true);
    expect(referralContestLaunchBroadcastMemo(42)).toBe("bo-referral-contest-100-v1:launch:42");
    expect(referralContestLaunchCommunityMemo).toBe("bo-referral-contest-100-v1:launch:community:oraien");
  });
});

describe("bo-referral-contest.sql", () => {
  const sql = readFileSync(path.resolve(__dirname, "../../bo-referral-contest.sql"), "utf8");
  it("is idempotent, owner-funded, and server-only", () => {
    expect(sql).toContain("create table if not exists public.hor_referral_contests");
    expect(sql).toContain("create table if not exists public.hor_referral_contest_winners");
    expect(sql).toContain("create table if not exists public.hor_referral_contest_announcements");
    expect(sql).toContain("add column if not exists is_banned");
    expect(sql).toContain("contest_key text not null unique");
    expect(sql).toContain("unique (contest_id, tg_id)");
    expect(sql).toContain("memo text not null unique");
    expect(sql).toContain("check (funding_source = 'owner')");
    expect(sql).toContain("pending_owner_approval");
    expect(sql).toContain("approved_unfunded");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on public.hor_referral_contests");
    expect(sql).toContain("to service_role");
    // The contest SQL never touches balances or the profit pool.
    expect(sql).not.toMatch(/update public\.hor_users|gram\s*=\s*gram|insert into public\.hor_profit_ledger/i);
  });
});
