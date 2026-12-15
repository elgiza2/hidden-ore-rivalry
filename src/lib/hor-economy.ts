// Pure economy rules for the real-payout layer (hor_* tables): mining servers,
// the 10% payout pool and the two biweekly contests. Shared by UI and server.
import { round } from "./zro-board";

/** Share of every profit GRAM that funds real payouts: 10 profit -> 1 payout. */
export const POOL_SHARE = 0.1;
/** Contest prize cap per contest per 14-day cycle, in GRAM. */
export const CONTEST_PRIZE_CAP_GRAM = 10_000;
export const CONTEST_DAYS = 14;
/** Top-10 split of a contest prize pool (percent, sums to 100). */
export const CONTEST_SPLIT = [40, 25, 15, 10, 5, 2, 1, 1, 0.5, 0.5] as const;
/** Click-verified ads per day that open the daily chest, and its GRAM reward. */
export const DAILY_CHEST_ADS = 10;
export const DAILY_CHEST_GRAM = 0.01;

export type ServerTier = { id: string; name: string; priceGram: number; ratePerHour: number; storageHours: number };
/** Mining servers. Tier 0 is free once the 0.08 GRAM activation is paid. */
export const SERVERS: ServerTier[] = [
  { id: "s0", name: "سيرفر البداية", priceGram: 0, ratePerHour: 0.0002, storageHours: 24 },
  { id: "s1", name: "سيرفر سبارك", priceGram: 0.5, ratePerHour: 0.0012, storageHours: 24 },
  { id: "s2", name: "سيرفر نوفا", priceGram: 2, ratePerHour: 0.006, storageHours: 36 },
  { id: "s3", name: "سيرفر كوانتم", priceGram: 8, ratePerHour: 0.03, storageHours: 48 },
  { id: "s4", name: "سيرفر أوميجا", priceGram: 30, ratePerHour: 0.15, storageHours: 72 },
];
export const serverTier = (id: string | null | undefined): ServerTier =>
  SERVERS.find((s) => s.id === id) ?? SERVERS[0]!;

/** GRAM mined since `fromMs`, capped by the server's storage. */
export function minedGram(tier: ServerTier, fromMs: number, nowMs: number): number {
  const hours = Math.min(Math.max(0, (nowMs - fromMs) / 3_600_000), tier.storageHours);
  return round(tier.ratePerHour * hours);
}

export type PoolState = { totalProfit: number; poolTotal: number; paidOut: number; reserved: number; available: number };
/** Pool = 10% of all profit, minus what was paid and what pending requests reserve. */
export function poolState(totalProfit: number, paidOut: number, reserved: number): PoolState {
  const poolTotal = round(totalProfit * POOL_SHARE);
  return {
    totalProfit: round(totalProfit), poolTotal, paidOut: round(paidOut), reserved: round(reserved),
    available: round(Math.max(0, poolTotal - paidOut - reserved)),
  };
}

/** Prize for one contest: up to 10,000 GRAM, never more than 10% of the period profit. */
export const contestPrize = (periodProfit: number): number =>
  round(Math.min(CONTEST_PRIZE_CAP_GRAM, Math.max(0, periodProfit) * POOL_SHARE));

/** GRAM for each rank (1-based) from a prize pool; ranks past the split get 0. */
export const contestShare = (prize: number, rank: number): number =>
  round((prize * (CONTEST_SPLIT[rank - 1] ?? 0)) / 100);
