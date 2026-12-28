import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/notify";
import { zroMe, type ZroMe } from "@/lib/zro.functions";

/** Telegram's signed launch data; empty in a normal browser (guest preview).
 *  Falls back to tgWebAppData in the URL hash/query, which some Telegram
 *  clients pass before the SDK script finishes loading. */
export const initData = (): string => {
  if (typeof window === "undefined") return "";
  const sdk = (window as any).Telegram?.WebApp?.initData as string | undefined;
  if (sdk) return sdk;
  try {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    return hash.get("tgWebAppData") || query.get("tgWebAppData") || "";
  } catch { return ""; }
};

/** Wait briefly for the Telegram SDK so first load inside Telegram does not
 *  race it and fall into guest mode. Resolves immediately in a browser. */
export async function waitInitData(): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const d = initData();
    if (d) return d;
    if (typeof window === "undefined" || !/tgWebApp/i.test(window.location.hash + window.location.search)) return "";
    await new Promise((r) => setTimeout(r, 100));
  }
  return initData();
}

export const ME_KEY = ["zro-me"] as const;

/** The signed-in player's GRAM balance, mining server. */
export function useZro() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ME_KEY, queryFn: async () => zroMe({ data: { initData: await waitInitData() } }), staleTime: 30_000 });
  const set = useCallback((m: ZroMe) => qc.setQueryData(ME_KEY, m), [qc]);
  return { me: q.data ?? null, set };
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

