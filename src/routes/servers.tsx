import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "@/lib/notify";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { act, initData, useZro } from "@/hooks/use-zro";
import { usePay } from "@/hooks/use-pay";
import { usePendingMined } from "@/hooks/use-pending-mined";
import { GRAM_ICON, SERVER_IMAGES } from "@/lib/zro-assets";
import { BOOST_END, MEGA_END, MEGA_PRICE_GRAM, PACKS, PACK_END, packsActive, SERVERS, boostActive, formatPower, isTimedServer, megaActive, serverDailyGram, serverTier } from "@/lib/boo-economy";
import { zroMiningClaim } from "@/lib/zro.functions";

export const Route = createFileRoute("/servers")({
  component: ServersPage,
  head: () => ({
    meta: [
      { title: "السيرفرات — Fero" },
      { name: "description", content: "سيرفرات تعدين GRAM: رقّي سيرفرك وعدّن أسرع." },
      { property: "og:title", content: "السيرفرات — Fero" },
      { property: "og:description", content: "سيرفرات تعدين GRAM: رقّي سيرفرك وعدّن أسرع." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function ServersPage() {
  const { me, set } = useZro();
  const [busy, setBusy] = useState(false);
  const payer = usePay();
  const tier = serverTier(me?.server);
  const pending = usePendingMined(me);

  const claim = async () => {
    setBusy(true);
    const r = await act(() => zroMiningClaim({ data: { initData: initData() } }));
    if (r) { set(r.me); toast(`جمعت ${r.mined} GRAM من التعدين`); }
    setBusy(false);
  };
  const buyServer = async (id: string, price: number) => {
    if (await payer.pay("S", price, id)) toast("السيرفر الجديد اشتغل");
  };

  return (
    <ZroPage>

      {megaActive() && me?.server !== "mega" && (
        <div className="bg-hero flex flex-col gap-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-xl font-extrabold">MEGA Server Offer</p>
            <span className="surface-strong shrink-0 rounded-full px-3 py-1 font-display text-sm font-bold">
              {Math.max(0, Math.floor((Date.parse(MEGA_END) - Date.now()) / 86_400_000))}d left
            </span>
          </div>
          <p className="text-sm">A big server for a small price: <b dir="ltr">0.15 GRAM/h</b> = <b dir="ltr">3.6 GRAM/day</b>.</p>
          <p className="text-sm">Normal price <s dir="ltr">75 GRAM</s> — now only <b dir="ltr">{MEGA_PRICE_GRAM} GRAM</b>, for 7 days only.</p>
          <button type="button" disabled={busy || payer.busy} onClick={() => buyServer("mega", MEGA_PRICE_GRAM)}
            className="btn-glossy btn-accent pressable flex h-12 items-center justify-center gap-2 rounded-full font-display text-base font-extrabold disabled:opacity-60">
            Get MEGA Server — <span dir="ltr">{MEGA_PRICE_GRAM}</span>
            <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
          </button>
        </div>
      )}

      {boostActive() && !isTimedServer(me?.server) && (
        <div className="bg-hero flex flex-col gap-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-xl font-extrabold">BOOST &amp; TURBO Servers</p>
            <span className="surface-strong shrink-0 rounded-full px-3 py-1 font-display text-sm font-bold">
              {Math.max(0, Math.floor((Date.parse(BOOST_END) - Date.now()) / 86_400_000))}d left
            </span>
          </div>
          <p className="text-sm"><b>BOOST</b> — <b dir="ltr">0.02 GRAM/h</b> for 7 days = <b dir="ltr">3.36 GRAM</b>, only <b dir="ltr">1 GRAM</b>.</p>
          <p className="text-sm"><b>TURBO</b> — <b dir="ltr">0.05 GRAM/h</b> for 7 days = <b dir="ltr">8.4 GRAM</b>, only <b dir="ltr">2 GRAM</b>.</p>
          <p className="text-sm">Each server mines for 7 days from purchase, then returns to the free server.</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy || payer.busy} onClick={() => buyServer("boost", 1)}
              className="btn-glossy btn-accent pressable flex h-12 flex-1 items-center justify-center gap-2 rounded-full font-display text-base font-extrabold disabled:opacity-60">
              Get BOOST — <span dir="ltr">1</span>
              <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
            </button>
            <button type="button" disabled={busy || payer.busy} onClick={() => buyServer("turbo", 2)}
              className="btn-glossy btn-accent pressable flex h-12 flex-1 items-center justify-center gap-2 rounded-full font-display text-base font-extrabold disabled:opacity-60">
              Get TURBO — <span dir="ltr">2</span>
              <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
            </button>
          </div>
        </div>
      )}

      {packsActive() && (
        <div className="bg-hero flex flex-col gap-3 rounded-[28px] p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-display text-xl font-extrabold">Fero Packs</p>
            <span className="surface-strong shrink-0 rounded-full px-3 py-1 font-display text-sm font-bold">
              {Math.max(0, Math.floor((Date.parse(PACK_END) - Date.now()) / 86_400_000))}d left
            </span>
          </div>
          <p className="text-sm">High-value 30-day mining packs from 0.1 to 25 GRAM. Each pack is once per account and does not stack; buying a pack replaces your current server for 30 days, then you return to the free server.</p>
          {PACKS.map((pack) => {
            const bought = me?.packsBought?.includes(pack.id);
            return (
              <div key={pack.id} className="surface flex items-center gap-3 rounded-[22px] p-3">
                <img src={SERVER_IMAGES[pack.id]} alt={pack.name} className="h-20 w-16 shrink-0 rounded-2xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-extrabold">{pack.name} — <span dir="ltr">{pack.priceGram} GRAM</span></p>
                  <p className="text-xs text-muted-foreground">Mines <b dir="ltr">{pack.dailyGram} GRAM/day</b> for 30 days = <b dir="ltr">{pack.totalGram} GRAM</b> mining balance.</p>
                  <p className="text-xs text-muted-foreground">{pack.extra}.</p>
                </div>
                <button type="button" disabled={busy || payer.busy || bought} onClick={() => buyServer(pack.id, pack.priceGram)}
                  className="btn-glossy btn-accent pressable shrink-0 rounded-full px-4 py-2 font-display text-sm font-extrabold disabled:opacity-60">
                  {bought ? "Bought" : <><span dir="ltr">{pack.priceGram}</span> GRAM</>}
                </button>
              </div>
            );
          })}
          <p className="text-xs">Terms: mining totals are balance mined over 30 days if you collect regularly. Withdrawals follow the normal funded payout pool and review rules, so the full mined balance is not guaranteed for instant withdrawal. The one-time 0.05 GRAM mining fee is separate if you have not paid it. No other fees.</p>
        </div>
      )}

      <div className="surface flex flex-col gap-4 rounded-[28px] p-5">
        <div className="flex items-center gap-3">
          <img src={SERVER_IMAGES[tier.id]} alt={tier.name} className="h-16 w-12 shrink-0 rounded-2xl object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">سيرفرك الحالي</p>
            <p className="font-display text-lg font-extrabold">{tier.name}</p>
            <p className="text-xs text-muted-foreground">
              قوة <span dir="ltr" className="font-bold text-foreground">{formatPower(tier)}</span> ·{" "}
              <span dir="ltr">{tier.ratePerHour}</span> GRAM/ساعة ·{" "}
              <span dir="ltr">{serverDailyGram(tier)}</span> GRAM/يوم · تخزين {tier.storageHours} ساعة
            </p>
          </div>
          <div className="text-left">
            <p dir="ltr" className="font-display text-xl font-extrabold tabular-nums text-accent">{pending.toFixed(6)}</p>
            <p className="text-[11px] text-muted-foreground">GRAM جاهز للجمع</p>
          </div>
        </div>
        <button type="button" disabled={busy || pending <= 0} onClick={claim} className="btn-glossy btn-accent pressable flex h-12 items-center justify-center rounded-full font-display text-base font-extrabold disabled:opacity-60">
          اجمع التعدين
        </button>
      </div>

      <Section title="السيرفرات">
        <div className="flex flex-col gap-3">
          {SERVERS.filter((sv) => (sv.id !== "mega" || megaActive() || me?.server === "mega") && (!isTimedServer(sv.id) || boostActive() || me?.server === sv.id)).sort((a, b) => (["boost","turbo","mega"].indexOf(a.id) + 1 || 99) - (["boost","turbo","mega"].indexOf(b.id) + 1 || 99)).map((sv) => {
            const current = me?.server === sv.id;
            return (
              <div key={sv.id} className={`surface flex items-stretch gap-4 overflow-hidden rounded-[26px] p-3 ${current ? "ring-2 ring-accent/70" : ""}`}>
                <img src={SERVER_IMAGES[sv.id]} alt={sv.name} className="h-32 w-24 shrink-0 rounded-[20px] object-cover" />
                <div className="flex min-w-0 flex-1 flex-col py-1">
                  <p className="font-display text-lg font-extrabold">{sv.name}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    قوة <span dir="ltr" className="font-bold text-foreground">{formatPower(sv)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span dir="ltr">{sv.ratePerHour}</span> GRAM/ساعة · <span dir="ltr">{serverDailyGram(sv)}</span> GRAM/يوم
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isTimedServer(sv.id) ? `يعدّن ${sv.id.startsWith("pack") ? 30 : 7} أيام من الشراء` : `تخزين ${sv.storageHours} ساعة`}
                    {sv.ratePerHour > tier.ratePerHour && (
                      <> · الترقية تزودك <span dir="ltr" className="font-bold text-accent">+{Math.round((sv.ratePerHour - tier.ratePerHour) * 24 * 1e6) / 1e6}</span> GRAM/يوم</>
                    )}
                  </p>
                  <div className="mt-auto pt-3">
                    {current ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-4 py-2 font-display text-sm font-bold text-accent">
                        <Check className="h-4 w-4" /> شغال دلوقتي
                      </span>
                    ) : sv.priceGram > 0 ? (
                      <button
                        type="button"
                        disabled={busy || payer.busy}
                        onClick={() => buyServer(sv.id, sv.priceGram)}
                        className="btn-glossy btn-accent pressable inline-flex items-center gap-1.5 rounded-full px-5 py-2 font-display text-sm font-extrabold disabled:opacity-60"
                      >
                        اشتري بـ <span dir="ltr">{sv.priceGram}</span>
                        <img src={GRAM_ICON} alt="GRAM" className="h-4 w-4 rounded-full" />
                      </button>
                    ) : (
                      <span className="inline-block rounded-full border border-border px-4 py-2 font-display text-sm font-bold text-muted-foreground">مجاني مع التفعيل</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-center text-xs text-muted-foreground">لما ترقّي، التعدين اللي اتجمع بيتحول لرصيدك على طول.</p>
      </Section>
    </ZroPage>
  );
}
