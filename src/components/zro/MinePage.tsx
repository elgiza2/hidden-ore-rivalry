import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Server, Trophy, Crown } from "lucide-react";
import { toast } from "@/lib/notify";
import ZroPage from "./ZroPage";
import { act, initData, useZro } from "@/hooks/use-zro";
import { usePendingMined } from "@/hooks/use-pending-mined";
import { GRAM_ICON } from "@/lib/zro-assets";
import { formatGram } from "@/lib/zro-format";
import { MINER_PASS_DAYS, MINER_PASS_PRICE_GRAM, MINER_PASS_ENTRY_PRICE_GRAM, MINER_PASS_REF, MINER_PASS_STORAGE_BONUS_HOURS, PACKS, packsActive, effectiveStorageHours, serverTier } from "@/lib/boo-economy";
import { zroMiningClaim, zroPayConfirm } from "@/lib/zro.functions";
import { usePay } from "@/hooks/use-pay";

/** A paid-but-unconfirmed Miner Pass memo survives reloads so the grant
 *  can be replayed (idempotent server-side) instead of paying twice. */
const PASS_MEMO_KEY = "bo_miner_pass_memo";

/** Home: the mining screen. Balance, server, live pending mined, claim, ads. */
export default function MinePage() {
  const { me, set } = useZro();
  const [busy, setBusy] = useState(false);
  const tier = serverTier(me?.server);
  const pending = usePendingMined(me);
  const payer = usePay();
  const passActive = !!me?.minerPassActive;
  const passUntil = me?.minerPassUntil ? new Date(me.minerPassUntil).toLocaleDateString() : null;
  const replayed = useRef(false);

  // Replay a stored pass memo once on open: if that payment landed, the
  // server grants/extends idempotently; if it never landed, nothing happens.
  useEffect(() => {
    if (replayed.current || !me) return;
    replayed.current = true;
    let memo: string | null = null;
    try { memo = localStorage.getItem(PASS_MEMO_KEY); } catch { /* storage unavailable */ }
    if (!memo) return;
    void zroPayConfirm({ data: { initData: initData(), memo } })
      .then((r) => {
        if (r.paid) {
          set(r.me);
          try { localStorage.removeItem(PASS_MEMO_KEY); } catch { /* ignore */ }
        }
      })
      .catch(() => { /* keep the memo for the next open */ });
  }, [me, set]);

  const buyPass = async () => {
    const ok = await payer.pay("P", me?.minerPassPriceGram ?? MINER_PASS_PRICE_GRAM, MINER_PASS_REF, (memo) => {
      try { localStorage.setItem(PASS_MEMO_KEY, memo); } catch { /* ignore */ }
    });
    if (ok) {
      try { localStorage.removeItem(PASS_MEMO_KEY); } catch { /* ignore */ }
      toast("Miner Pass اشتغل");
    }
  };

  const claim = async () => {
    setBusy(true);
    const r = await act(() => zroMiningClaim({ data: { initData: initData() } }));
    if (r) { set(r.me); toast(`جمعت ${r.mined} GRAM من التعدين`); }
    setBusy(false);
  };
  const startMining = async () => {
    const ok = await payer.pay("V", 0.05, "start");
    if (ok) toast("بدأ التعدين");
  };

  return (
    <ZroPage>
      <div className="flex flex-col items-center gap-1 py-6 text-center">
        <img src={GRAM_ICON} alt="GRAM" className={`h-20 w-20 rounded-full ${passActive ? "ring-4 ring-amber-400 ring-offset-2 ring-offset-background" : ""}`} />
        <p className="mt-2 text-xs text-muted-foreground">رصيدك</p>
        <p dir="ltr" className="font-display text-5xl font-extrabold tabular-nums">
          {formatGram(me?.gram ?? 0)} <span className="text-2xl text-accent">GRAM</span>
        </p>
      </div>

      {!me?.verified && (
        <div className="surface flex flex-col gap-3 rounded-[24px] p-5 text-center">
          <p className="font-display text-base font-extrabold">Start Mining · 0.05 GRAM</p>
          <p className="text-xs text-muted-foreground">رسوم بدء التعدين مرة واحدة بس 0.05 GRAM، والتعدين مش هيبدأ قبل الدفع</p>
          <button type="button" disabled={busy || payer.busy} onClick={startMining} className="btn-glossy btn-accent pressable flex h-14 items-center justify-center rounded-full font-display text-lg font-extrabold disabled:opacity-60">
            ادفع 0.05 GRAM وابدأ التعدين
          </button>
        </div>
      )}

      <div className="surface flex flex-col gap-4 rounded-[28px] p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-foreground/5">
            <Server className="h-5 w-5 text-accent" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-base font-extrabold">{tier.name}</p>
            <p className="text-xs text-muted-foreground">
              بيعدّن <span dir="ltr">{tier.ratePerHour}</span> GRAM في الساعة · تخزين {effectiveStorageHours(tier, passActive)} ساعة
            </p>
          </div>
          <Link to="/servers" className="pressable shrink-0 rounded-full border border-border px-3 py-1.5 font-display text-xs font-bold">
            رقّي
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {passActive
              ? `Miner Pass شغال لحد ${passUntil ?? ""}`
              : `Miner Pass — إطار ذهبي وتخزين أطول ${MINER_PASS_STORAGE_BONUS_HOURS} ساعة لمدة ${MINER_PASS_DAYS} يوم`}
          </p>
          <button
            type="button"
            disabled={busy || payer.busy}
            onClick={buyPass}
            className="pressable shrink-0 rounded-full border border-amber-400/60 px-3 py-1.5 font-display text-xs font-bold disabled:opacity-60"
          >
            {passActive ? "مدّد" : "اشتري"} · <span dir="ltr">{me?.minerPassEntryEligible ? <><s>{MINER_PASS_PRICE_GRAM}</s> {MINER_PASS_ENTRY_PRICE_GRAM}</> : MINER_PASS_PRICE_GRAM} GRAM</span>
          </button>
        </div>

        <div className="text-center">
          <p className="text-xs text-muted-foreground">GRAM اتعدّن ولسه ما اتجمعش</p>
          <p dir="ltr" className="font-display text-4xl font-extrabold tabular-nums text-accent">
            {pending.toFixed(6)}
          </p>
        </div>

        <button
          type="button"
          disabled={busy || pending <= 0 || !me?.verified}
          onClick={claim}
          className="btn-glossy btn-accent pressable flex h-14 items-center justify-center rounded-full font-display text-lg font-extrabold disabled:opacity-60"
        >
          اجمع التعدين
        </button>
      </div>



      <section className="flex flex-col gap-3">
        <h2 className="px-1 font-display text-xl font-extrabold">التخفيضات</h2>
        <button type="button" disabled={busy || payer.busy} onClick={buyPass} className="surface pressable flex items-center gap-3 rounded-[24px] p-4 text-start disabled:opacity-60">
          <Crown className="h-10 w-10 shrink-0 text-amber-400" />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-extrabold">Miner Pass — خصم 90٪ على أول مرة</span>
            <span className="block text-xs text-muted-foreground">إطار ذهبي وتخزين أطول {MINER_PASS_STORAGE_BONUS_HOURS} ساعة لمدة {MINER_PASS_DAYS} يوم</span>
          </span>
          <span dir="ltr" className="shrink-0 text-end font-display font-extrabold">
            {me?.minerPassEntryEligible ? <><s className="block text-xs text-muted-foreground">{MINER_PASS_PRICE_GRAM} GRAM</s><span className="text-accent">{MINER_PASS_ENTRY_PRICE_GRAM} GRAM</span></> : <>{MINER_PASS_PRICE_GRAM} GRAM</>}
          </span>
        </button>
        {packsActive() && (
          <Link to="/servers" className="bg-hero pressable flex flex-col gap-2 rounded-[24px] p-4">
            <span className="font-display text-base font-extrabold">Fero Packs — 0.1 to 25 GRAM</span>
            {PACKS.map((pack) => (
              <span key={pack.id} className="flex items-center justify-between gap-3 text-sm">
                <span>{pack.name}</span>
                <span dir="ltr" className="font-bold">{pack.priceGram} GRAM → {pack.totalGram} GRAM / 30d</span>
              </span>
            ))}
            <span className="text-xs">Tap to buy — once per account, terms on the servers page.</span>
          </Link>
        )}
        <Link to="/servers" className="surface pressable flex items-center gap-3 rounded-[24px] p-4">
          <Server className="h-10 w-10 shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-base font-extrabold">خصومات السيرفرات</span>
            <span className="block text-xs text-muted-foreground">شوف السيرفرات المخفضة المتاحة دلوقتي</span>
          </span>
          <span className="shrink-0 rounded-full border border-border px-3 py-1.5 font-display text-xs font-bold">شوف</span>
        </Link>
      </section>

      <Link to="/contests" className="bg-hero pressable flex items-center gap-3 rounded-[24px] p-4">
        <Trophy className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-base font-extrabold">مسابقتين كل أسبوعين</span>
          <span className="block text-xs">جوائز لحد 10,000 GRAM لأفضل الداعين</span>
        </span>
      </Link>

    </ZroPage>
  );
}
