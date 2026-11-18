// Rewards for time spent playing games. Pure rules shared by the server and the games page.
import type { Reward } from "./zro-board";

/** Paid for every full minute of play. */
export const PLAY_REWARD_PER_MINUTE: Reward = { zro: 0.002, gram: 0, energy: 0, xp: 5, spins: 0 };
/** Most minutes one game session can pay for. */
export const PLAY_SESSION_MAX_MINUTES = 10;
/** Most paid minutes per player per day (UTC). */
export const PLAY_DAILY_MAX_MINUTES = 30;

/** Paid minutes for a session that ran `ms`, given minutes already paid today. */
export function paidMinutes(ms: number, minutesToday: number): number {
  const played = Math.floor(Math.max(0, ms) / 60_000);
  const left = Math.max(0, PLAY_DAILY_MAX_MINUTES - minutesToday);
  return Math.min(played, PLAY_SESSION_MAX_MINUTES, left);
}

export const playReward = (minutes: number): Reward => ({
  zro: Math.round(PLAY_REWARD_PER_MINUTE.zro * minutes * 1e6) / 1e6,
  gram: 0, energy: 0, spins: 0, xp: PLAY_REWARD_PER_MINUTE.xp * minutes,
});
