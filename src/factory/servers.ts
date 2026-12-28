import { SERVERS, type ServerTier } from "@/lib/hor-economy";
import { getAppConfig } from "./runtime";

/** Same mining rates/storage as Bo; names, optional prices, and images come from the active app config. */
export function brandedServers(slug?: string): ServerTier[] {
  const brand = getAppConfig(slug).servers;
  return SERVERS.map((tier) => {
    const over = brand[tier.id];
    if (!over) return tier;
    return {
      ...tier,
      name: over.name || tier.name,
      priceGram: over.priceGram ?? tier.priceGram,
    };
  });
}

export function brandedServerTier(id: string | null | undefined, slug?: string): ServerTier {
  return brandedServers(slug).find((s) => s.id === id) ?? brandedServers(slug)[0]!;
}

export function brandedServerImage(id: string, fallback: string, slug?: string): string {
  return getAppConfig(slug).servers[id]?.image ?? fallback;
}

export function brandedServerPrice(id: string, slug?: string): number | null {
  const t = brandedServers(slug).find((s) => s.id === id);
  return t && t.priceGram > 0 ? t.priceGram : null;
}
