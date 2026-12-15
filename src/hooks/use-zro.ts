import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/notify";
import { zroMe, type ZroMe } from "@/lib/zro.functions";
import { applyRegen, msUntilNextEnergy, canRoll } from "@/lib/zro-board";

/** Telegram's signed launch data; empty in a normal browser. */
export const initData = (): string =>
  typeof window === "undefined" ? "" : ((window as any).Telegram?.WebApp?.initData as string) ?? "";

export const ME_KEY = ["zro-me"] as const;

/** The signed-in player's balances from the database, with live energy refill. */
export function useZro() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ME_KEY, queryFn: () => zroMe({ data: { initData: initData() } }), staleTime: 30_000 });
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const me = q.data ? { ...q.data, ...applyRegen(q.data, now) } : null;
  const set = useCallback((m: ZroMe) => qc.setQueryData(ME_KEY, m), [qc]);
  return { me, set, nextEnergyIn: me ? msUntilNextEnergy(me, now) : null, canRoll: me ? canRoll(me) : false };
}

/** Runs a server action and shows its Arabic error message as a toast. */
export async function act<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    toast(e instanceof Error ? e.message : "حصلت مشكلة");
    return null;
  }
}

/** Shows a rewarded ad (AdsGram, Monetag fallback). Resolves the click flag
    only when the player tapped the ad itself; null when no reward is due. */
export async function showAd(block?: string): Promise<{ clicked: boolean } | null> {
  const { showRewardedAd } = await import("@/lib/ads");
  try { return await showRewardedAd(block); }
  catch (e) { toast(e instanceof Error ? e.message : "الإعلان مش جاهز، جرب كمان شوية"); return null; }
}
