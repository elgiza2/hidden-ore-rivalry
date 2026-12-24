import { createFileRoute } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine, X } from "lucide-react";
import { toast } from "@/lib/notify";
import { dateLocale } from "@/lib/i18n";
import { useEffect, useState } from "react";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { act, initData, useZro } from "@/hooks/use-zro";
import { GRAM_ICON, WALLET_ICON } from "@/lib/zro-assets";
import { formatGram } from "@/lib/zro-format";
import {
  zroAttachWithdrawalFee,
  zroRetryWithdrawals,
  zroSetWallet,
  zroWithdraw,
  zroWithdrawals,
} from "@/lib/zro.functions";
import { WITHDRAWALS_PER_USER_24H_MAX, countWithdrawals24h } from "@/lib/hor-economy";
import { appGiftGram, appWithdrawalFeeGram, appWithdrawalServerGram } from "@/factory/economy";
import { usePay } from "@/hooks/use-pay";
import { shortAddress, useTonWallet } from "@/hooks/use-ton-wallet";
import { getAppConfig } from "@/factory/runtime";
import VerifyGate from "@/components/zro/VerifyGate";
import { uiText } from "@/factory/english";

export const Route = createFileRoute("/wallet")({
  component: WalletPage,
  head: () => ({
    meta: [
      { title: uiText(`المحفظة — ${getAppConfig().name}`) },
      { name: "description", content: uiText("رصيدك من GRAM، وسحب على محفظتك.") },
      { property: "og:title", content: uiText(`المحفظة — ${getAppConfig().name}`) },
      { property: "og:description", content: uiText("رصيدك من GRAM، وسحب على محفظتك.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function WalletPage() {
  const { me, set } = useZro();
  const wallet = useTonWallet();
  const { pay } = usePay();
  const [feeMemo, setFeeMemo] = useState("");
  const [sheet, setSheet] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      amount: number;
      feeGram: number;
      feePaid: boolean;
      status: string;
      reason: string | null;
      createdAt: string;
      txHash: string | null;
    }>
  >([]);

  const loadHistory = () => {
    act(() => zroWithdrawals({ data: { initData: initData() } })).then(
      (rows) => rows && setHistory(rows),
    );
  };
  useEffect(() => {
    loadHistory();
    // Auto-retry pending approved withdrawals, then refresh the history.
    act(() => zroRetryWithdrawals({ data: { initData: initData() } })).then((r) => {
      if (r?.paid) loadHistory();
    });
  }, []);

  // Save the connected wallet address on the player's account.
  useEffect(() => {
    if (wallet.address && me && wallet.address !== me.wallet) {
      act(() => zroSetWallet({ data: { initData: initData(), wallet: wallet.address } })).then(
        (m) => m && set(m),
      );
    }
  }, [wallet.address, me?.wallet]);

  // Max 2 withdrawals/24h (sent + queued + processing); server enforces
  // the same cap, this only keeps the UI honest before the tap.
  const withdrawals24h = countWithdrawals24h(
    history.map((w) => ({ status: w.status, created_at: w.createdAt })),
  );
  const withdrawLimitReached = withdrawals24h >= WITHDRAWALS_PER_USER_24H_MAX;

  const withdraw = async () => {
    if (!wallet.address) {
      wallet.connect();
      return;
    }
    setBusy(true);
    let memo = feeMemo;
    const feeGram = appWithdrawalFeeGram();
    if (feeGram > 0 && !memo) {
      const ok = await pay("W", feeGram, "", (m) => {
        memo = m;
        setFeeMemo(m);
      });
      if (!ok) {
        setBusy(false);
        return;
      }
    }
    const m = await act(() =>
      zroWithdraw({ data: { initData: initData(), amount: Number(amount), feeMemo: memo } }),
    );
    if (m) {
      set(m);
      setSheet(false);
      setAmount("");
      setFeeMemo("");
      loadHistory();
      toast(
        m.withdrawPaid
          ? uiText("السحب اتبعت على محفظتك")
          : m.withdrawStatus === "server"
            ? `Buy a ${appWithdrawalServerGram()} GRAM server to accept your withdrawal`
            : m.withdrawStatus === "review"
              ? uiText("طلب السحب قيد المراجعة، تابع حالته في سجل السحب")
              : uiText("طلب السحب قيد المعالجة، تابع حالته في سجل السحب"),
      );
    }
    setBusy(false);
  };

  return (
    <ZroPage profile={false}>
      <VerifyGate />
      <div className="flex flex-col items-center gap-1 py-6 text-center">
        <img src={GRAM_ICON} alt="GRAM" className="h-20 w-20 rounded-full" />
        <p className="mt-2 text-xs text-muted-foreground">{uiText("رصيدك")}</p>
        <p dir="ltr" className="font-display text-5xl font-extrabold tabular-nums">
          {formatGram(me?.gram ?? 0)} <span className="text-2xl text-accent">GRAM</span>
        </p>
        {me?.giftClaimed && appGiftGram() > 0 && (
          <p className="text-xs font-bold text-accent">
            Gift +{appGiftGram().toLocaleString("en-US")} GRAM added to your balance
          </p>
        )}
      </div>

      {!wallet.address && (
        <button
          type="button"
          onClick={wallet.connect}
          className="btn-glossy btn-invite pressable flex h-14 items-center justify-center rounded-[20px] font-display text-base font-bold"
        >
          {uiText("ربط المحفظة")}
        </button>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={withdrawLimitReached}
          onClick={() => setSheet(true)}
          className="surface pressable flex h-14 items-center justify-center gap-2 rounded-[20px] font-display font-bold disabled:opacity-40"
        >
          <ArrowUpFromLine className="h-5 w-5" /> {uiText("سحب")}
        </button>
        <button
          type="button"
          onClick={
            wallet.address
              ? () => toast("المحفظة مربوطة، أي دفع بيتم منها على طول")
              : wallet.connect
          }
          className="surface pressable flex h-14 items-center justify-center gap-2 rounded-[20px] font-display font-bold"
        >
          <ArrowDownToLine className="h-5 w-5" /> {uiText("إيداع")}
        </button>
      </div>

      {withdrawLimitReached && (
        <p className="text-center text-xs text-muted-foreground">
          {uiText("وصلت لحد السحب: مرتين كل 24 ساعة")}
        </p>
      )}

      <div className="surface flex items-center gap-3 rounded-[26px] p-4">
        <img src={WALLET_ICON} alt="" className="h-12 w-12 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{uiText("محفظة GRAM")}</p>
          <p dir="ltr" className="truncate text-right font-display text-base font-bold">
            {wallet.address ? shortAddress(wallet.address) : uiText("غير متصلة")}
          </p>
        </div>
        <button
          type="button"
          onClick={wallet.address ? wallet.disconnect : wallet.connect}
          className="btn-glossy btn-invite pressable rounded-full px-4 py-2 font-display text-sm font-bold"
        >
          {wallet.address ? uiText("فصل") : uiText("ربط المحفظة")}
        </button>
      </div>

      <Section title={uiText("سجل السحب")}>
        <div className="surface flex flex-col divide-y divide-border rounded-[24px] px-4">
          {history.length === 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {uiText("لسه ما سحبتش حاجة")}
            </p>
          )}
          {history.map((w) => {
            const label =
              w.status === "paid"
                ? uiText("وصل ✓")
                : w.status === "rejected"
                  ? uiText("اترفض ورجع الرصيد")
                  : w.status === "processing"
                    ? uiText("بيتبعت دلوقتي")
                    : w.reason === "server"
                      ? "Buy server first"
                      : w.reason === "review"
                        ? uiText("قيد المراجعة")
                        : uiText("قيد المعالجة");
            return (
              <div key={w.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p
                    dir="ltr"
                    className="text-right font-display text-base font-extrabold tabular-nums"
                  >
                    {formatGram(w.amount)} <span className="text-xs text-accent">GRAM</span>
                  </p>
                  {w.feeGram > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      Withdrawal fee {formatGram(w.feeGram)} GRAM from your wallet
                    </p>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(w.createdAt).toLocaleString(dateLocale(), {
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`rounded-full px-2.5 py-1 font-display text-[11px] font-bold ${w.status === "paid" ? "bg-accent/15 text-accent" : w.status === "rejected" ? "bg-destructive/15 text-destructive" : "bg-foreground/10 text-muted-foreground"}`}
                  >
                    {label}
                  </span>
                  {w.status === "pending" && w.feePaid && w.reason === "server" && (
                    <a href="/servers" className="text-[11px] font-bold text-accent underline">
                      Buy a {appWithdrawalServerGram()} GRAM server to accept this withdrawal
                    </a>
                  )}
                  {w.status === "pending" && !w.feePaid && (
                    <button
                      type="button"
                      className="text-[11px] font-bold text-accent underline"
                      onClick={async () => {
                        let memo = "";
                        const ok = await pay("W", appWithdrawalFeeGram(), "", (m) => {
                          memo = m;
                        });
                        if (ok) {
                          await act(() =>
                            zroAttachWithdrawalFee({
                              data: { initData: initData(), id: w.id, feeMemo: memo },
                            }),
                          );
                          loadHistory();
                        }
                      }}
                    >
                      Pay the {appWithdrawalFeeGram()} GRAM withdrawal fee from your wallet
                    </button>
                  )}
                  {w.status === "paid" && w.txHash && (
                    <a
                      href={`https://tonviewer.com/transaction/${w.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-accent underline"
                    >
                      {uiText("رابط المعاملة")}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {sheet && (
        <div
          className="fixed inset-0 z-[500000] flex items-end bg-background/70"
          onClick={() => setSheet(false)}
        >
          <div
            className="pb-tg-safe mx-auto flex w-full max-w-[430px] flex-col gap-3 rounded-t-[30px] border-t border-border bg-background p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="font-display text-xl font-extrabold">{uiText("سحب GRAM")}</p>
              <button
                type="button"
                aria-label={uiText("إغلاق")}
                onClick={() => setSheet(false)}
                className="surface pressable grid h-9 w-9 place-items-center rounded-full"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              dir="ltr"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.0"
              className="surface h-12 rounded-2xl px-4 text-right font-display text-lg font-bold outline-none"
            />
            <p className="text-xs text-muted-foreground">
              {appWithdrawalFeeGram() > 0
                ? `The amount you enter is what will be sent to your wallet. The ${appWithdrawalFeeGram()} GRAM withdrawal fee is paid from your connected wallet on every withdrawal and is not deducted from your balance. After paying the fee, buy a ${appWithdrawalServerGram()} GRAM server to accept your withdrawal. Maximum 2 withdrawals every 24 hours.`
                : "The amount you enter is what will be sent to your wallet. Maximum 2 withdrawals every 24 hours."}
            </p>
            {Number(amount) > 0 && (
              <p dir="ltr" className="text-right font-display text-sm font-bold tabular-nums">
                {formatGram(Number(amount))} GRAM from balance
                {appWithdrawalFeeGram() > 0
                  ? ` + ${appWithdrawalFeeGram()} GRAM fee from wallet`
                  : ""}
              </p>
            )}
            <button
              type="button"
              disabled={busy || withdrawLimitReached}
              onClick={withdraw}
              className="btn-glossy btn-accent pressable mb-2 h-12 rounded-full font-display text-lg font-extrabold"
            >
              {uiText("اسحب")}
            </button>
          </div>
        </div>
      )}
    </ZroPage>
  );
}
