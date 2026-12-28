import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { act, initData } from "@/hooks/use-zro";
import { toast } from "@/lib/notify";
import { t } from "@/lib/i18n";
import {
  adminAddProfit,
  adminDeleteTask,
  adminMe,
  adminPayoutDecision,
  adminPool,
  adminRetryPayout,
  adminSaveTask,
  adminSetTaskAdmin,
  adminStats,
  adminTasks,
  adminProfitPost,
  adminTestChannelPost,
  adminFrostBroadcast,
  adminReferralContest,
  adminReferralContestApprove,
} from "@/lib/zro-admin.functions";
import { getAppConfig } from "@/factory/runtime";
import { uiText } from "@/factory/english";

export const Route = createFileRoute("/101")({
  component: AdminPage,
  head: () => ({ meta: [{ title: getAppConfig().name }, { name: "robots", content: "noindex" }] }),
});

type Task = {
  id?: string;
  title: string;
  url: string;
  chat_id: string | null;
  active: boolean;
  expires_at?: string | null;
};
const EMPTY: Task = { title: "", url: "", chat_id: "", active: true };

function AdminPage() {
  const me = useQuery({
    queryKey: ["zro-admin-me"],
    queryFn: () => adminMe({ data: { initData: initData() } }),
  });
  if (me.isLoading)
    return (
      <ZroPage>
        <p className="text-center text-sm text-muted-foreground">…</p>
      </ZroPage>
    );
  if (!me.data?.role)
    return (
      <ZroPage>
        <div className="surface flex flex-col items-center gap-3 rounded-[20px] p-5 text-center">
          <p className="text-sm text-muted-foreground">
            {uiText("لوحة الأدمن بتفتح من تيليجرام بس علشان نتأكد إنك المالك.")}
          </p>
          <a
            href="https://t.me/Ceyominibot?startapp=101"
            className="btn-glossy btn-invite pressable rounded-full px-5 py-2.5 font-display text-sm font-bold"
          >
            {uiText("افتح لوحة الأدمن من تيليجرام")}
          </a>
        </div>
      </ZroPage>
    );
  return (
    <ZroPage>
      <p dir="ltr" className="pb-1 text-center text-[11px] text-muted-foreground">
        Bo admin · {me.data.version}
      </p>
      {me.data.role === "owner" && (
        <>
          <Stats />
          <ReferralContest />
          <Pool />
        </>
      )}
      <Tasks />
    </ZroPage>
  );
}

function Stats() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["zro-admin-stats"],
    queryFn: () => adminStats({ data: { initData: initData() } }),
    refetchInterval: 30_000,
  });
  const [name, setName] = useState("");
  const d = q.data;
  const setAdmin = async (username: string, remove = false) => {
    const r = await act(() =>
      adminSetTaskAdmin({ data: { initData: initData(), username, remove } }),
    );
    if (r) {
      setName("");
      qc.invalidateQueries({ queryKey: ["zro-admin-stats"] });
      toast.success(uiText("تم"));
    }
  };
  const box = (label: string, value: string | number) => (
    <div className="surface rounded-[20px] p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p dir="ltr" className="text-start font-display text-xl font-extrabold">
        {value}
      </p>
    </div>
  );
  return (
    <>
      <Section title={uiText("الإحصائيات")}>
        <div className="grid grid-cols-2 gap-3">
          {box(uiText("المستخدمين"), d?.users ?? "…")}
          {box(uiText("جداد آخر 24 ساعة"), d?.users24 ?? "…")}
          {box(uiText("مفعّلين"), d?.verified ?? "…")}
          {box(uiText("أدمن المهام"), d?.admins?.length ?? "…")}
          {box(uiText("المدفوعات"), d?.payments ?? "…")}
          {box(uiText("طلبات السحب"), d?.withdrawals ?? "…")}
          {box(uiText("GRAM اتدفع"), d ? d.gram.toFixed(2) : "…")}
          {box(uiText("GRAM آخر 24 ساعة"), d ? d.gram24.toFixed(2) : "…")}
        </div>
      </Section>
      <Section title={uiText("الأرباح بالـGRAM")}>
        <div className="grid grid-cols-2 gap-3">
          {box(uiText("صافي الربح GRAM"), d?.profit ? d.profit.netGram : "…")}
          {box(uiText("مدفوعات داخلة GRAM"), d?.profit ? d.profit.paymentsInGram : "…")}
          {box(uiText("داخل آخر 24 ساعة GRAM"), d?.profit ? d.profit.paymentsIn24Gram : "…")}
          {box(uiText("رسوم التفعيل GRAM"), d?.profit ? d.profit.verifyFeesGram : "…")}
          {box(uiText("دخول المسابقات GRAM"), d?.profit ? d.profit.contestEntriesGram : "…")}
          {box(uiText("مشتركين المسابقة"), d?.profit ? d.profit.contestEntrants : "…")}
          {box(uiText("أرباح إعلانات تقديرية GRAM"), d?.profit ? d.profit.adRevenueEstGram : "…")}
          {box(uiText("إعلانات متكليكة"), d?.profit ? d.profit.clickedAds : "…")}
          {box(uiText("إعلانات آخر 24 ساعة"), d?.profit ? d.profit.clickedAds24 : "…")}
          {box(uiText("أرباح إعلانات مسجلة GRAM"), d?.profit ? d.profit.recordedAdsGram : "…")}
          {box(uiText("سحوبات اتدفعت GRAM"), d?.profit ? d.profit.payoutPaidGram : "…")}
          {box(uiText("سحوبات مستنية GRAM"), d?.profit ? d.profit.payoutPendingGram : "…")}
          {box(uiText("رسوم شبكة GRAM"), d?.profit ? d.profit.feesGram : "…")}
          {box(uiText("سعر التحويل"), d?.profit ? `1 GRAM = ${d.profit.rate} GRAM` : "…")}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {uiText(
            "الصافي = مدفوعات داخلة + أرباح إعلانات تقديرية (أقل تقدير) − سحوبات اتدفعت − رسوم شبكة. كل الأرقام بالـGRAM.",
          )}
        </p>
      </Section>
      <Section title={uiText("آخر المدفوعات")}>
        <div className="surface flex flex-col divide-y divide-border rounded-[20px] px-3">
          {(d?.recent ?? []).map((p: any) => (
            <div key={p.memo} dir="ltr" className="flex items-center justify-between py-2 text-xs">
              <span>
                {p.kind}
                {p.ref ? `·${p.ref}` : ""} · {p.tg_id}
              </span>
              <b>
                {Number(p.amount)} GRAM
                {d?.profit && d.profit.rate > 1
                  ? ` = ${(Number(p.amount) / d.profit.rate).toFixed(4)} GRAM`
                  : ""}
              </b>
            </div>
          ))}
          {d && d.recent.length === 0 && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {uiText("مفيش مدفوعات لسه")}
            </p>
          )}
        </div>
      </Section>
      <Section title={uiText("أدمن المهام")}>
        <div className="surface flex flex-col gap-2 rounded-[20px] p-3">
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              dir="ltr"
              placeholder="@username"
              className="min-w-0 flex-1 rounded-2xl bg-muted px-3 py-2 text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => name && setAdmin(name)}
              className="btn-glossy btn-invite pressable rounded-full px-4 font-display text-sm font-bold"
            >
              {uiText("أضف")}
            </button>
          </div>
          {(d?.admins ?? []).map((a: any) => (
            <div key={a.tg_id} className="flex items-center justify-between text-sm">
              <span dir="ltr">@{a.username ?? a.tg_id}</span>
              <button
                type="button"
                aria-label={uiText("شيل")}
                onClick={() => setAdmin(a.username ?? "", true)}
                className="pressable text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

function Tasks() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["zro-admin-tasks"],
    queryFn: () => adminTasks({ data: { initData: initData() } }),
  });
  const [edit, setEdit] = useState<Task | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["zro-admin-tasks"] });
    qc.invalidateQueries({ queryKey: ["zro-tasks"] });
  };
  const save = async () => {
    if (!edit) return;
    const r = await act(() => adminSaveTask({ data: { initData: initData(), task: edit } }));
    if (r) {
      setEdit(null);
      refresh();
      toast.success(uiText("اتحفظت"));
    }
  };
  const del = async (id: string) => {
    if (!confirm(t("تمسح المهمة؟"))) return;
    const r = await act(() => adminDeleteTask({ data: { initData: initData(), id } }));
    if (r) {
      refresh();
      toast.success(uiText("اتمسحت"));
    }
  };
  const field = "rounded-2xl bg-muted px-3 py-2 text-sm outline-none";
  return (
    <Section title={uiText("المهام")}>
      {edit ? (
        <div className="surface flex flex-col gap-2 rounded-[20px] p-3">
          <input
            value={edit.title}
            onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            placeholder={uiText("اسم المهمة")}
            className={field}
          />
          <input
            value={edit.url}
            onChange={(e) => setEdit({ ...edit, url: e.target.value })}
            dir="ltr"
            placeholder="https://t.me/..."
            className={field}
          />
          <input
            value={edit.chat_id ?? ""}
            onChange={(e) => setEdit({ ...edit, chat_id: e.target.value })}
            dir="ltr"
            placeholder={uiText("@channel (للتحقق من الانضمام)")}
            className={field}
          />
          <p className="text-xs text-muted-foreground">
            {uiText("مكافأة كل مهمة ثابتة: 0.001 GRAM")}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={edit.active}
              onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
            />{" "}
            {uiText("ظاهرة")}
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              className="btn-glossy btn-success pressable flex-1 rounded-full py-2 font-display text-sm font-bold"
            >
              {uiText("احفظ")}
            </button>
            <button
              type="button"
              onClick={() => setEdit(null)}
              className="surface pressable flex-1 rounded-full py-2 font-display text-sm font-bold"
            >
              {uiText("إلغاء")}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEdit({ ...EMPTY })}
          className="btn-glossy btn-invite pressable w-full rounded-full py-2.5 font-display text-sm font-bold"
        >
          {uiText("مهمة جديدة")}
        </button>
      )}
      <div className="surface mt-3 flex flex-col divide-y divide-border rounded-[20px] px-3">
        {(q.data ?? []).map((t: any) => (
          <div key={t.id} className="flex items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <p className={`truncate text-sm font-bold ${t.active ? "" : "opacity-50"}`}>
                {t.title}
              </p>
              <p dir="ltr" className="truncate text-start text-[11px] text-muted-foreground">
                {t.url}
              </p>
            </div>
            <button
              type="button"
              aria-label={uiText("تعديل")}
              onClick={() => setEdit({ ...t })}
              className="pressable p-1"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label={uiText("مسح")}
              onClick={() => del(t.id)}
              className="pressable p-1 text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Referral contest: 2-day window, 100 GRAM OWNER-FUNDED liability
 *  (never pool money, never auto-paid). Approve here or from the owner
 *  Telegram DM after funding the payout wallet. */
function ReferralContest() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hor-admin-referral-contest"],
    queryFn: () => adminReferralContest({ data: { initData: initData() } }),
    refetchInterval: 30_000,
  });
  const [busy, setBusy] = useState(false);
  const d = q.data;
  if (!d?.available || !d.contest) return null;
  const c = d.contest;
  const unpaid = d.winners.filter((w: any) => w.status !== "paid");
  const approve = async () => {
    if (
      !confirm(
        `Approve the referral contest payout? This sends ${unpaid.reduce((a: number, w: any) => a + w.amountGram, 0)} GRAM of OWNER money from the payout wallet. Fund the wallet first — if it does not hold enough, nothing is sent.`,
      )
    )
      return;
    setBusy(true);
    const r = await act(() =>
      adminReferralContestApprove({ data: { initData: initData(), contestId: c.id } }),
    );
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["hor-admin-referral-contest"] });
    if (r)
      toast[r.ok ? "success" : "error"](
        r.paid.length
          ? `Paid ${r.paid.map((p: any) => `${p.amountGram} GRAM`).join(", ")}`
          : r.underfunded
            ? "Not sent: payout wallet underfunded. Fund it, then approve again."
            : r.awaitingWallet.length
              ? "Winner has no linked wallet yet."
              : `Status: ${r.status}`,
      );
  };
  return (
    <Section title="Referral contest — 100 GRAM">
      <div dir="ltr" className="flex flex-col gap-2 text-start">
        <p className="text-xs font-bold text-destructive">
          Owner-funded liability: {c.liabilityGram} GRAM. Not paid from the payout pool. Never
          auto-paid — your approval plus a funded payout wallet are required.
        </p>
        <p className="text-xs text-muted-foreground">
          Status: <b>{c.status}</b> · {c.startsAt} to {c.endsAt}
        </p>
        {d.board.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Leaderboard: {d.board.map((b: any) => `#${b.rank} ${b.name} (${b.score})`).join(" · ")}
          </p>
        )}
        {d.winners.map((w: any) => (
          <p key={w.id} className="text-xs">
            <b>{w.name}</b> · {w.score} referrals · <b>{w.amountGram} GRAM</b> · {w.status}
            {w.wallet ? ` · ${w.wallet}` : " · no wallet linked"}
            {w.payoutError ? ` · ${w.payoutError}` : ""}
          </p>
        ))}
        {unpaid.length > 0 && (
          <button
            type="button"
            onClick={approve}
            disabled={busy}
            className="btn-glossy btn-success pressable mt-1 rounded-full px-4 py-2 font-display text-sm font-bold disabled:opacity-50"
          >
            Approve and pay winners (owner-funded)
          </button>
        )}
      </div>
    </Section>
  );
}

/** Payout pool, ad-revenue profit entry, and the pending payout queue. */
function Pool() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hor-admin-pool"],
    queryFn: () => adminPool({ data: { initData: initData() } }),
    refetchInterval: 30_000,
  });
  const [amount, setAmount] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["hor-admin-pool"] });
  };
  const addProfit = async () => {
    const r = await act(() =>
      adminAddProfit({ data: { initData: initData(), amount: Number(amount), source: "ads" } }),
    );
    if (r) {
      setAmount("");
      refresh();
      toast.success(uiText("اتسجل الربح"));
    }
  };
  const retry = async (id: string) => {
    const r = await act(() => adminRetryPayout({ data: { initData: initData(), id } }));
    refresh();
    if (r)
      toast[r.paid ? "success" : "error"](
        r.paid ? uiText("اتبعت على المحفظة") : uiText("الإرسال فشل، شوف سبب الخطأ تحت الطلب"),
      );
  };
  const decide = async (id: string, paid: boolean) => {
    const r = await act(() => adminPayoutDecision({ data: { initData: initData(), id, paid } }));
    if (r) {
      refresh();
      toast.success(paid ? uiText("اتعلم مدفوع") : uiText("اترفض ورجع الرصيد"));
    }
  };
  const profitPost = async () => {
    const r = await act(() => adminProfitPost({ data: { initData: initData() } }));
    if (r) toast.success(uiText("اتنشر بوست الأرباح في مجتمع بو"));
  };
  const [frostBusy, setFrostBusy] = useState(false);
  const [frostProgress, setFrostProgress] = useState("");
  const frostBroadcast = async () => {
    if (frostBusy) return;
    if (
      !confirm(
        uiText(
          "تبعت برودكاست Frost لكل مستخدمين Bo؟ كل مستخدم هيوصله مرة واحدة بس، ولو ضغطت تاني مش هيتكرر.",
        ),
      )
    )
      return;
    setFrostBusy(true);
    let offset: number | null = 0;
    let sent = 0,
      failed = 0,
      skipped = 0,
      total = 0;
    try {
      while (offset !== null) {
        const r = await act(() =>
          adminFrostBroadcast({ data: { initData: initData(), offset: offset ?? 0 } }),
        );
        if (!r) break;
        sent += r.sent;
        failed += r.failed;
        skipped += r.skippedAlreadySent;
        total = r.total;
        offset = r.nextOffset;
        setFrostProgress(
          uiText(`اتبعت ${sent} · فشل ${failed} · اتبعت قبل كده ${skipped} · من ${total}`),
        );
      }
      if (offset === null) toast.success(uiText(`خلص برودكاست Frost: اتبعت ${sent} من ${total}`));
    } finally {
      setFrostBusy(false);
      refresh();
    }
  };
  const testChannel = async () => {
    const r = await act(() => adminTestChannelPost({ data: { initData: initData() } }));
    if (r) toast.success(uiText("اتنشر بوست الاختبار في قناة السحوبات"));
  };
  const pool = q.data?.pool;
  const box = (label: string, value: number) => (
    <div className="surface rounded-[20px] p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p dir="ltr" className="text-start font-display text-xl font-extrabold">
        {value}
      </p>
    </div>
  );
  return (
    <>
      <Section title={uiText("صندوق الدفع (10% من الأرباح)")}>
        <div className="grid grid-cols-2 gap-3">
          {box(uiText("إجمالي الأرباح GRAM"), pool?.totalProfit ?? 0)}
          {box(uiText("الصندوق GRAM"), pool?.poolTotal ?? 0)}
          {box(uiText("اتدفع GRAM"), pool?.paidOut ?? 0)}
          {box(uiText("متاح GRAM"), pool?.available ?? 0)}
          {box(uiText("التزامات المستخدمين GRAM"), q.data?.liabilities?.liabilities ?? 0)}
          {box(uiText("غير مغطى من الصندوق GRAM"), q.data?.liabilities?.uncovered ?? 0)}
        </div>
        {q.data?.liabilities?.alert && (
          <p className="mt-3 rounded-[20px] bg-destructive/10 p-3 text-xs font-bold text-destructive">
            {uiText(
              "تنبيه: أرصدة المستخدمين أكبر من الصندوق — السحوبات هتقف عند حد الصندوق لحد ما الأرباح تكبر. ما تزودش مكافآت دلوقتي.",
            )}
          </p>
        )}
        <div className="surface mt-3 flex gap-2 rounded-[20px] p-3">
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            dir="ltr"
            inputMode="decimal"
            placeholder={uiText("أرباح إعلانات GRAM")}
            className="min-w-0 flex-1 rounded-2xl bg-muted px-3 py-2 text-sm outline-none"
          />
          <button
            type="button"
            onClick={addProfit}
            className="btn-glossy btn-invite pressable rounded-full px-4 font-display text-sm font-bold"
          >
            {uiText("سجّل ربح")}
          </button>
        </div>
      </Section>
      <Section title={uiText("منشور الأرباح")}>
        <p className="text-xs text-muted-foreground">
          {uiText("بينشر بوست زيادة الأرباح في قناة المجتمع بضغطة واحدة.")}
        </p>
        <button
          type="button"
          onClick={profitPost}
          className="btn-glossy btn-invite pressable mt-2 rounded-full px-4 py-2 font-display text-sm font-bold"
        >
          {uiText("انشر بوست الأرباح في مجتمع بو")}
        </button>
      </Section>
      <Section title={uiText("برودكاست Frost")}>
        <p className="text-xs text-muted-foreground">
          بيبعت فيديو Frost لكل مستخدمين Bo مرة واحدة بس لكل مستخدم (زرار Open Frost بس)، ولو ضغطت
          تاني مش هيتكرر لحد — هيوصل بس للي انضموا بعد أول مرة. بيبدأ لوحده أصلاً من فحص الصحة بعد
          النشر على دفعات، والزرار ده احتياطي يدوي بس.
          {typeof q.data?.frostBroadcastSent === "number" &&
            uiText(` اتعلم لحد دلوقتي: ${q.data.frostBroadcastSent} مستخدم.`)}
        </p>
        <button
          type="button"
          disabled={frostBusy}
          onClick={frostBroadcast}
          className="btn-glossy btn-invite pressable mt-2 rounded-full px-4 py-2 font-display text-sm font-bold disabled:opacity-50"
        >
          {frostBusy ? uiText("بيتبعت…") : uiText("ابعت برودكاست Frost لكل المستخدمين")}
        </button>
        {frostProgress && <p className="mt-2 text-xs text-muted-foreground">{frostProgress}</p>}
      </Section>
      <Section title={uiText("قناة إثبات السحوبات")}>
        <p className="text-xs text-muted-foreground">
          {uiText(
            `القناة: ${q.data?.withdrawalsChannel ?? "@bogramio"} — كل سحب يوصل بيتنشر فيها بالمبلغ ورابط المعاملة. (WITHDRAWALS_CHANNEL_ID في أسرار Lovable بيغيرها، ولازم البوت يكون أدمن في القناة.)`,
          )}
        </p>
        <button
          type="button"
          onClick={testChannel}
          className="btn-glossy btn-invite pressable mt-2 rounded-full px-4 py-2 font-display text-sm font-bold"
        >
          {uiText("بوست اختبار في القناة")}
        </button>
      </Section>
      <Section title={uiText("طلبات سحب مستنية")}>
        <div className="surface flex flex-col divide-y divide-border rounded-[20px] px-3">
          {(q.data?.pending ?? []).map((w: any) => (
            <div key={w.id} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p dir="ltr" className="text-start font-display text-sm font-extrabold">
                  {Number(w.amount)} {String(w.coin).toUpperCase()}
                </p>
                <p dir="ltr" className="truncate text-start text-[11px] text-muted-foreground">
                  {w.tg_id} · {w.address}
                </p>
                {w.risk_reasons && (
                  <p className="text-[11px] font-bold text-destructive">
                    مراجعة ({w.risk_score}): {w.risk_reasons}
                  </p>
                )}
                {!w.risk_reasons && Number(w.amount) > (pool?.available ?? 0) && (
                  <p className="text-[11px] font-bold text-destructive">
                    مستني: الصندوق المتاح ({pool?.available ?? 0} GRAM) مش مكفي المبلغ — سجّل أرباح
                    أو ادفع يدويًا
                  </p>
                )}
                {!w.risk_reasons && Number(w.amount) <= (pool?.available ?? 0) && (
                  <p className="text-[11px] font-bold text-destructive">
                    {uiText(
                      "مستني: الإرسال التلقائي فشل (محفظة الدفع/الرصيد) — راجع الأسرار واشحن المحفظة",
                    )}
                  </p>
                )}
                {w.payout_error && (
                  <p dir="ltr" className="text-start text-[11px] font-bold text-destructive">
                    payout_error: {w.payout_error}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => retry(w.id)}
                className="btn-glossy btn-invite pressable rounded-full px-3 py-1.5 font-display text-xs font-bold"
              >
                {uiText("إعادة إرسال")}
              </button>
              <button
                type="button"
                onClick={() => decide(w.id, true)}
                className="btn-glossy btn-success pressable rounded-full px-3 py-1.5 font-display text-xs font-bold"
              >
                {uiText("اتدفع")}
              </button>
              <button
                type="button"
                onClick={() => decide(w.id, false)}
                className="surface pressable rounded-full px-3 py-1.5 font-display text-xs font-bold text-destructive"
              >
                {uiText("رفض")}
              </button>
            </div>
          ))}
          {q.data && q.data.pending.length === 0 && (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {uiText("مفيش طلبات مستنية")}
            </p>
          )}
        </div>
      </Section>
    </>
  );
}
