import { createFileRoute } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine, X } from "lucide-react";
import { toast } from "@/lib/notify";
import { useEffect, useState } from "react";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import ActivationCard from "@/components/zro/ActivationCard";
import { act, initData, useZro } from "@/hooks/use-zro";
import { GRAM_ICON, WALLET_ICON } from "@/lib/zro-assets";
import { formatGram } from "@/lib/zro-format";
import { DAILY_CHEST_ADS, DAILY_CHEST_GRAM, MIN_WITHDRAW } from "@/lib/hor-economy";
import { zroSetWallet, zroWithdraw } from "@/lib/zro.functions";
import { shortAddress, useTonWallet } from "@/hooks/use-ton-wallet";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
  head: () => ({
    meta: [
      { title: "المحفظة — GRAM Miner" },
      { name: "description", content: "رصيدك من GRAM، وسحب على محفظتك." },
      { property: "og:title", content: "المحفظة — GRAM Miner" },
      { property: "og:description", content: "رصيدك من GRAM، وسحب على محفظتك." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function WalletPage() {
  const { me, set } = useZro();
  const wallet = useTonWallet();
  const [sheet, setSheet] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  // Save the connected wallet address on the player's account.
  useEffect(() => {
    if (wallet.address && me && wallet.address !== me.wallet) {
      act(() => zroSetWallet({ data: { initData: initData(), wallet: wallet.address } })).then((m) => m && set(m));
    }
  }, [wallet.address, me?.wallet]);

  const withdraw = async () => {
    setBusy(true);
    const m = await act(() => zroWithdraw({ data: { initData: initData(), amount: Number(amount) } }));
    if (m) { set(m); setSheet(false); setAmount(""); toast("طلب السحب اتسجل"); }
    setBusy(false);
  };

  return (
    <ZroPage profile={false}>
      <div className="flex flex-col items-center gap-1 py-6 text-center">
        <img src={GRAM_ICON} alt="GRAM" className="h-20 w-20 rounded-full" />
        <p className="mt-2 text-xs text-muted-foreground">رصيدك</p>
        <p dir="ltr" className="font-display text-5xl font-extrabold tabular-nums">
          {formatGram(me?.gram ?? 0)} <span className="text-2xl text-accent">GRAM</span>
        </p>
      </div>

      {me && !me.verified && <ActivationCard />}

      {!wallet.address && (
        <button type="button" onClick={wallet.connect} className="btn-glossy btn-invite pressable flex h-14 items-center justify-center rounded-[20px] font-display text-base font-bold">
          ربط المحفظة
        </button>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => setSheet(true)} className="surface pressable flex h-14 items-center justify-center gap-2 rounded-[20px] font-display font-bold">
          <ArrowUpFromLine className="h-5 w-5" /> سحب
        </button>
        <button type="button" onClick={wallet.address ? () => toast("المحفظة مربوطة، أي دفع بيتم منها على طول") : wallet.connect} className="surface pressable flex h-14 items-center justify-center gap-2 rounded-[20px] font-display font-bold">
          <ArrowDownToLine className="h-5 w-5" /> إيداع
        </button>
      </div>

      <div className="surface flex items-center gap-3 rounded-[26px] p-4">
        <img src={WALLET_ICON} alt="" className="h-12 w-12 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">محفظة GRAM</p>
          <p dir="ltr" className="truncate text-right font-display text-base font-bold">{wallet.address ? shortAddress(wallet.address) : "غير متصلة"}</p>
        </div>
        <button type="button" onClick={wallet.address ? wallet.disconnect : wallet.connect} className="btn-glossy btn-invite pressable rounded-full px-4 py-2 font-display text-sm font-bold">
          {wallet.address ? "فصل" : "ربط المحفظة"}
        </button>
      </div>

      <Section title="صندوق اليوم">
        <div className="surface flex flex-col gap-2 rounded-[24px] p-4">
          <p className="text-xs text-muted-foreground">
            شاهدت <b className="text-foreground">{me?.adsToday ?? 0}/{DAILY_CHEST_ADS}</b> إعلان مضغوط
            {me?.chestClaimed ? " · خدت مكافأة النهارده" : <> · كمّلهم وخد <b dir="ltr" className="text-foreground">{DAILY_CHEST_GRAM}</b> GRAM</>}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.min(100, ((me?.adsToday ?? 0) / DAILY_CHEST_ADS) * 100)}%` }}
            />
          </div>
        </div>
      </Section>

      {sheet && (
        <div className="fixed inset-0 z-[500000] flex items-end bg-background/70" onClick={() => setSheet(false)}>
          <div className="pb-tg-safe mx-auto flex w-full max-w-[430px] flex-col gap-3 rounded-t-[30px] border-t border-border bg-background p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-display text-xl font-extrabold">سحب GRAM</p>
              <button type="button" aria-label="إغلاق" onClick={() => setSheet(false)} className="surface pressable grid h-9 w-9 place-items-center rounded-full"><X className="h-5 w-5" /></button>
            </div>
            <input dir="ltr" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`${MIN_WITHDRAW}`} className="surface h-12 rounded-2xl px-4 text-right font-display text-lg font-bold outline-none" />
            <p className="text-xs text-muted-foreground">أقل سحب <b dir="ltr">{MIN_WITHDRAW}</b> GRAM. بيوصل على المحفظة المربوطة، والسحوبات بتتنفذ على دفعات.</p>
            <button type="button" disabled={busy} onClick={withdraw} className="btn-glossy btn-accent pressable mb-2 h-12 rounded-full font-display text-lg font-extrabold">اسحب</button>
          </div>
        </div>
      )}
    </ZroPage>
  );
}
