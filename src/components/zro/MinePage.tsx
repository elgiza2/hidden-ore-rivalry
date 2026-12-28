import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Server, Trophy, Tv } from "lucide-react";
import { toast } from "@/lib/notify";
import ZroPage from "./ZroPage";
import CrossPromo from "./CrossPromo";
import { act, initData, showAd, useZro } from "@/hooks/use-zro";
import { usePendingMined } from "@/hooks/use-pending-mined";
import { GRAM_ICON } from "@/lib/zro-assets";
import { formatGram } from "@/lib/zro-format";
import {
  AD_MILESTONE_ADS,
  AD_MILESTONE_GRAM,
  MINER_PASS_DAYS,
  MINER_PASS_PRICE_GRAM,
  MINER_PASS_ENTRY_PRICE_GRAM,
  MINER_PASS_REF,
  MINER_PASS_STORAGE_BONUS_HOURS,
  effectiveStorageHours,
} from "@/lib/hor-economy";
import { brandedServerTier } from "@/factory/servers";
import { zroAd, zroMiningClaim, zroPayConfirm } from "@/lib/zro.functions";
import { usePay } from "@/hooks/use-pay";
import VerifyGate from "./VerifyGate";
import { uiText } from "@/factory/english";

/** A paid-but-unconfirmed Miner Pass memo survives reloads so the grant
 *  can be replayed (idempotent server-side) instead of paying twice. */
const PASS_MEMO_KEY = "bo_miner_pass_memo";

/** Home: the mining screen. Balance, server, live pending mined, claim, ads. */
export default function MinePage() {
  const { me, set } = useZro();
  const [busy, setBusy] = useState(false);
  const tier = brandedServerTier(me?.server);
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
    try {
      memo = localStorage.getItem(PASS_MEMO_KEY);
    } catch {
      /* storage unavailable */
    }
    if (!memo) return;
    void zroPayConfirm({ data: { initData: initData(), memo } })
      .then((r) => {
        if (r.paid) {
          set(r.me);
          try {
            localStorage.removeItem(PASS_MEMO_KEY);
          } catch {
            /* ignore */
          }
        }
      })
      .catch(() => {
        /* keep the memo for the next open */
      });
  }, [me, set]);

  const buyPass = async () => {
    const ok = await payer.pay(
      "P",
      me?.minerPassPriceGram ?? MINER_PASS_PRICE_GRAM,
      MINER_PASS_REF,
      (memo) => {
        try {
          localStorage.setItem(PASS_MEMO_KEY, memo);
        } catch {
          /* ignore */
        }
      },
    );
    if (ok) {
      try {
        localStorage.removeItem(PASS_MEMO_KEY);
      } catch {
        /* ignore */
      }
      toast(uiText("Miner Pass اشتغل"));
    }
  };

  const claim = async () => {
    setBusy(true);
    const r = await act(() => zroMiningClaim({ data: { initData: initData() } }));
    if (r) {
      set(r.me);
      toast(uiText(`جمعت ${r.mined} GRAM من التعدين`));
    }
    setBusy(false);
  };
  const watch = async () => {
    setBusy(true);
    const ad = await showAd();
    if (ad) {
      const m = await act(() =>
        zroAd({ data: { initData: initData(), purpose: "credit", clicked: ad.clicked } }),
      );
      if (m) {
        set(m);
        toast(
          uiText(
            m.milestone
              ? `كملت ${AD_MILESTONE_ADS} إعلان وخدت ${AD_MILESTONE_GRAM} GRAM`
              : "اتحسب الإعلان",
          ),
        );
      }
    }
    setBusy(false);
  };

  return (
    <ZroPage>
      <VerifyGate />
      <div className="flex flex-col items-center gap-1 py-6 text-center">
        <img
          src={GRAM_ICON}
          alt="GRAM"
          className={`h-20 w-20 rounded-full ${passActive ? "ring-4 ring-amber-400 ring-offset-2 ring-offset-background" : ""}`}
        />
        <p className="mt-2 text-xs text-muted-foreground">{uiText("رصيدك")}</p>
        <p dir="ltr" className="font-display text-5xl font-extrabold tabular-nums">
          {formatGram(me?.gram ?? 0)} <span className="text-2xl text-accent">GRAM</span>
        </p>
      </div>

      <div className="surface flex flex-col gap-4 rounded-[28px] p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-foreground/5">
            <Server className="h-5 w-5 text-accent" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-base font-extrabold">{tier.name}</p>
            <p className="text-xs text-muted-foreground">
              {uiText("بيعدّن")} <span dir="ltr">{tier.ratePerHour}</span>{" "}
              {uiText("GRAM في الساعة · تخزين")} {effectiveStorageHours(tier, passActive)}{" "}
              {uiText("ساعة")}
            </p>
          </div>
          <Link
            to="/servers"
            className="pressable shrink-0 rounded-full border border-border px-3 py-1.5 font-display text-xs font-bold"
          >
            {uiText("رقّي")}
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {passActive
              ? uiText(`Miner Pass شغال لحد ${passUntil ?? ""}`)
              : uiText(
                  `Miner Pass — إطار ذهبي وتخزين أطول ${MINER_PASS_STORAGE_BONUS_HOURS} ساعة لمدة ${MINER_PASS_DAYS} يوم`,
                )}
          </p>
          <button
            type="button"
            disabled={busy || payer.busy}
            onClick={buyPass}
            className="pressable shrink-0 rounded-full border border-amber-400/60 px-3 py-1.5 font-display text-xs font-bold disabled:opacity-60"
          >
            {uiText(passActive ? "مدّد" : "اشتري")} ·{" "}
            <span dir="ltr">
              {me?.minerPassEntryEligible ? (
                <>
                  <s>{MINER_PASS_PRICE_GRAM}</s> {MINER_PASS_ENTRY_PRICE_GRAM}
                </>
              ) : (
                MINER_PASS_PRICE_GRAM
              )}{" "}
              GRAM
            </span>
          </button>
        </div>

        <div className="text-center">
          <p className="text-xs text-muted-foreground">{uiText("GRAM اتعدّن ولسه ما اتجمعش")}</p>
          <p dir="ltr" className="font-display text-4xl font-extrabold tabular-nums text-accent">
            {pending.toFixed(6)}
          </p>
        </div>

        <button
          type="button"
          disabled={busy || pending <= 0}
          onClick={claim}
          className="btn-glossy btn-accent pressable flex h-14 items-center justify-center rounded-full font-display text-lg font-extrabold disabled:opacity-60"
        >
          {uiText("اجمع التعدين")}
        </button>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={watch}
        className="surface pressable flex items-center gap-3 rounded-[24px] p-4 disabled:opacity-60"
      >
        <Tv className="h-8 w-8 shrink-0 text-accent" />
        <div className="flex-1 text-start">
          <p className="font-display text-sm font-bold">{uiText("شاهد إعلان واضغط عليه")}</p>
          <p className="text-xs text-muted-foreground">
            {uiText("إعلانات مضغوطة بس، وتتكرر بلا حدود")}
          </p>
        </div>
      </button>

      <div className="surface flex flex-col gap-2 rounded-[24px] p-4">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 font-display text-sm font-extrabold">
            {uiText(`شاهد ${AD_MILESTONE_ADS} إعلان وخد ${AD_MILESTONE_GRAM} GRAM`)}
          </p>
          <span
            dir="ltr"
            className="surface-strong shrink-0 rounded-full px-2.5 py-1 font-display text-xs font-bold"
          >
            {me?.adMilestone ?? 0}/{AD_MILESTONE_ADS}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${((me?.adMilestone ?? 0) / AD_MILESTONE_ADS) * 100}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {uiText("إعلانات مضغوطة بس، وتتكرر بلا حدود")}
        </p>
      </div>

      <Link to="/contests" className="bg-hero pressable flex items-center gap-3 rounded-[24px] p-4">
        <Trophy className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-base font-extrabold">
            {uiText("مسابقتين كل أسبوعين")}
          </span>
          <span className="block text-xs">
            {uiText("جوائز لحد 10,000 GRAM لأفضل الداعين وأكتر مشاهدين إعلانات")}
          </span>
        </span>
      </Link>

      <CrossPromo />
    </ZroPage>
  );
}
