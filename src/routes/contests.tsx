import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Trophy, Users, Tv, Timer, Ticket, Crown, Share2, Check } from "lucide-react";
import ZroPage from "@/components/zro/ZroPage";
import { initData } from "@/hooks/use-zro";
import { GRAM_ICON } from "@/lib/zro-assets";
import { CONTEST_SPLIT, PAID_CONTEST_ENTRY_GRAM, PAID_CONTEST_REF } from "@/lib/hor-economy";
import {
  zroContests,
  zroPaidContest,
  zroReferralContest,
  zroUseContestTicket,
} from "@/lib/zro.functions";
import { usePay } from "@/hooks/use-pay";
import { toast } from "@/lib/notify";
import { getAppConfig, referralUrl } from "@/factory/runtime";
import { uiText } from "@/factory/english";

export const Route = createFileRoute("/contests")({
  component: ContestsPage,
  head: () => ({
    meta: [
      { title: uiText(`المسابقات — ${getAppConfig().name}`) },
      {
        name: "description",
        content: uiText(
          "مسابقتين كل أسبوعين بجوائز لحد 10,000 GRAM: أفضل الداعين وأكتر مشاهدين إعلانات.",
        ),
      },
    ],
  }),
});

function useCountdown(endsAt?: string, english = false) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!endsAt) return "";
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const d = Math.floor(ms / 86_400_000),
    h = Math.floor((ms % 86_400_000) / 3_600_000);
  if (english) return d > 0 ? `${d}d ${h}h` : `${h}h`;
  return d > 0 ? uiText(`${d} يوم و${h} ساعة`) : uiText(`${h} ساعة`);
}

const META = {
  invites: {
    icon: Users,
    title: uiText("مسابقة الدعوات"),
    rule: uiText("النقطة لما اللي دعوته يدفع التفعيل 0.05 GRAM"),
    unit: uiText("دعوة مدفوعة"),
  },
  ads: {
    icon: Tv,
    title: uiText("مسابقة الإعلانات"),
    rule: uiText("النقطة للإعلان اللي ضغطت عليه بنفسك"),
    unit: uiText("إعلان مضغوط"),
  },
} as const;

/** Paid contest: entry 0.5 GRAM, fixed 1,000 GRAM prize. Ranked by
 *  click-verified ads among entrants. */
function PaidContestCard() {
  const qc = useQueryClient();
  const payer = usePay();
  const q = useQuery({
    queryKey: ["hor-paid-contest"],
    queryFn: () => zroPaidContest({ data: { initData: initData() } }),
  });
  const c = q.data;
  const left = useCountdown(c?.endsAt, true);
  if (q.isLoading || !c) return null;
  const notStarted = Date.now() < new Date(c.startsAt).getTime();
  const enter = async () => {
    if (await payer.pay("C", PAID_CONTEST_ENTRY_GRAM, PAID_CONTEST_REF)) {
      toast("You are in — watch ads and tap them to climb the ranking");
      qc.invalidateQueries({ queryKey: ["hor-paid-contest"] });
    }
  };
  const useTicket = async () => {
    try {
      await zroUseContestTicket({ data: { initData: initData() } });
      toast("Ticket used — you are in. Watch ads and tap them to climb the ranking");
      qc.invalidateQueries({ queryKey: ["hor-paid-contest"] });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not use ticket");
    }
  };
  const share = () => {
    const tgId = (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id ?? "";
    const link = referralUrl(tgId);
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Join the ${getAppConfig().name} contest and win 1,000 GRAM`)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };
  return (
    <section dir="ltr" className="surface flex flex-col gap-4 rounded-[28px] p-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/15">
          <Crown className="h-8 w-8 text-accent" />
        </span>
        <h2 className="font-display text-3xl font-extrabold leading-tight">
          Win <span dir="ltr">1,000 GRAM</span>
        </h2>
        <ul className="flex flex-col gap-1 text-sm font-semibold leading-relaxed">
          <li>
            Entry is only <span dir="ltr">0.5 GRAM</span>
          </li>
          <li>Top 10 win · ranked by clicked ads</li>
          <li>Ends December 24</li>
          <li>Invite a friend who joins the contest, get 1 free ticket</li>
        </ul>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="surface-strong rounded-2xl px-2 py-3">
          <p className="text-xs font-bold text-muted-foreground">Prize</p>
          <p dir="ltr" className="font-display text-3xl font-extrabold tabular-nums">
            1,000 <span className="text-base">GRAM</span>
          </p>
        </div>
        <div className="surface-strong rounded-2xl px-2 py-3">
          <p className="text-xs font-bold text-muted-foreground">Entrants</p>
          <p dir="ltr" className="font-display text-3xl font-extrabold tabular-nums">
            {c.entrants}
          </p>
        </div>
      </div>
      <p className="flex items-center justify-center gap-1.5 text-center font-display text-sm font-bold">
        <Timer className="h-4 w-4" />{" "}
        {notStarted ? "Entry open now" : c.active ? `${left} left` : "Contest ended"}
      </p>
      {c.entered ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl bg-accent/15 px-4 py-4 text-center font-display text-base font-extrabold">
          <Check className="h-5 w-5" /> You are in · your rank {c.myRank ? `#${c.myRank}` : "—"}
        </p>
      ) : notStarted ? (
        <button
          type="button"
          disabled
          className="w-full rounded-2xl bg-accent px-4 py-4 font-display text-lg font-extrabold text-accent-foreground opacity-60"
        >
          Entry open now
        </button>
      ) : c.active ? (
        <button
          type="button"
          onClick={enter}
          disabled={payer.busy}
          className="btn-glossy btn-invite pressable flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 font-display text-lg font-extrabold disabled:opacity-60"
        >
          <Ticket className="h-6 w-6" /> Join contest — <span dir="ltr">0.5 GRAM</span>
        </button>
      ) : (
        <p className="text-center text-sm font-bold text-muted-foreground">Contest ended</p>
      )}
      {(c.tickets ?? 0) > 0 && (
        <p className="text-center font-display text-sm font-extrabold">Free tickets: {c.tickets}</p>
      )}
      {!c.entered && c.active && (c.tickets ?? 0) > 0 && (
        <button
          type="button"
          onClick={useTicket}
          className="btn-glossy btn-invite pressable flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 font-display text-lg font-extrabold"
        >
          <Ticket className="h-6 w-6" /> Use ticket — free entry
        </button>
      )}
      <button
        type="button"
        onClick={share}
        className="btn-glossy btn-invite pressable flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 font-display text-lg font-extrabold"
      >
        <Share2 className="h-6 w-6" /> Share & invite friends
      </button>
      <div className="flex flex-col">
        {c.board.length === 0 && (
          <p className="py-3 text-center text-sm text-muted-foreground">
            No entrants yet, be the first
          </p>
        )}
        {c.board.map((b) => (
          <div
            key={b.rank}
            className={`flex items-center gap-3 rounded-2xl px-2.5 py-2 ${b.me ? "bg-accent/15" : ""}`}
          >
            <span
              className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold ${b.rank === 1 ? "bg-accent text-accent-foreground" : "bg-foreground/5"}`}
            >
              {b.rank}
            </span>
            <span className="min-w-0 flex-1 truncate font-display text-sm font-bold">
              {b.me ? "You" : "Anonymous participant"}
            </span>
          </div>
        ))}
      </div>
      <p className="text-center text-xs font-semibold text-muted-foreground">
        Participant names and earnings are hidden
      </p>
    </section>
  );
}

/** Referral contest: 2-day window from activation, top referrer by
 *  verified + active referrals wins 100 GRAM (ties split equally).
 *  Clean plain leaderboard — no extra cards or boxes. Hidden entirely
 *  until the contest is activated. */
function ReferralContestSection() {
  const q = useQuery({
    queryKey: ["hor-referral-contest"],
    queryFn: () => zroReferralContest({ data: { initData: initData() } }),
  });
  const c = q.data;
  const left = useCountdown(c?.endsAt ?? undefined, true);
  if (!c?.available) return null;
  const ended = !c.active;
  const share = () => {
    const tgId = (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id ?? "";
    const link = referralUrl(tgId);
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Join ${getAppConfig().name}, mine GRAM, and help me win the 100 GRAM referral contest`)}`;
    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, "_blank");
  };
  return (
    <section dir="ltr" className="flex flex-col gap-3 px-1 py-2">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="font-display text-2xl font-extrabold leading-tight">
          Referral Contest · Win <span dir="ltr">{c.prizeGram} GRAM</span>
        </h2>
        <p className="text-sm font-semibold text-muted-foreground">
          Top referrer in 2 days wins. A referral counts when your friend pays verification and
          stays active. Ties split the prize equally.
        </p>
        <p className="flex items-center gap-1.5 font-display text-sm font-bold">
          <Timer className="h-4 w-4" /> {ended ? "Contest ended" : `${left} left`}
          <span className="text-muted-foreground">
            · Your score {c.myScore}
            {c.myRank ? ` · rank #${c.myRank}` : ""}
          </span>
        </p>
      </div>
      {ended && c.winners.length > 0 && (
        <p className="text-center font-display text-sm font-extrabold">
          {c.winners
            .map((w) => `${w.name}${w.me ? " (you)" : ""} — ${w.amountGram} GRAM`)
            .join(" · ")}
        </p>
      )}
      {ended && c.winners.length === 0 && (
        <p className="text-center text-sm font-semibold text-muted-foreground">
          No verified and active referrals were counted, so there is no winner.
        </p>
      )}
      {!ended && (
        <button
          type="button"
          onClick={share}
          className="btn-glossy btn-invite pressable flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-4 font-display text-lg font-extrabold"
        >
          <Share2 className="h-6 w-6" /> Invite friends
        </button>
      )}
      <div className="flex flex-col divide-y divide-border">
        {c.board.length === 0 && (
          <p className="py-3 text-center text-sm text-muted-foreground">
            No counted referrals yet. Be the first.
          </p>
        )}
        {c.board.map((b) => (
          <div
            key={b.rank}
            className={`flex items-center gap-3 px-1 py-2.5 ${b.me ? "font-extrabold" : ""}`}
          >
            <span className="w-6 shrink-0 text-center font-display text-sm font-extrabold tabular-nums">
              {b.rank}
            </span>
            {b.photo ? (
              <img
                src={b.photo}
                alt=""
                className="h-9 w-9 shrink-0 rounded-full object-cover"
                loading="lazy"
              />
            ) : (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/20 font-display text-sm font-extrabold">
                {(b.name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase()}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate font-display text-sm font-bold">
              {b.name}
              {b.me ? " (you)" : ""}
            </span>
            <span className="shrink-0 text-end">
              <span dir="ltr" className="font-display text-sm font-extrabold tabular-nums">
                {b.score}
              </span>
              <span className="block text-[10px] leading-none text-muted-foreground">
                verified + active
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ContestsPage() {
  const q = useQuery({
    queryKey: ["hor-contests"],
    queryFn: () => zroContests({ data: { initData: initData() } }),
  });
  const contests = q.data ?? [];
  const left = useCountdown(contests[0]?.endsAt);

  return (
    <ZroPage>
      <div className="bg-hero flex flex-col items-center gap-2 rounded-[28px] px-5 py-6 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-background/40">
          <Trophy className="h-7 w-7" />
        </span>
        <p className="font-display text-2xl font-extrabold leading-tight">
          {uiText("مسابقتين كل أسبوعين")}
        </p>
        <p className="flex items-center gap-1.5 text-sm">
          {uiText("جوائز لحد")} <b dir="ltr">10,000</b>
          <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
          {uiText("GRAM لأول 10 في كل مسابقة")}
        </p>
        {left && (
          <p className="mt-1 flex items-center gap-1.5 rounded-full bg-background/60 px-3.5 py-1.5 font-display text-sm font-bold">
            <Timer className="h-4 w-4" /> فاضل {left}
          </p>
        )}
      </div>

      <ReferralContestSection />

      <PaidContestCard />

      {q.isLoading && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {uiText("بنحمّل المسابقات…")}
        </p>
      )}
      {q.isError && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {uiText("مش قادرين نحمّل المسابقات دلوقتي، جرب تاني")}
        </p>
      )}

      {contests.map((c) => {
        const m = META[c.kind];
        return (
          <section key={c.kind} className="surface flex flex-col gap-4 rounded-[28px] p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-foreground/5">
                <m.icon className="h-6 w-6 text-accent" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-extrabold leading-tight">{m.title}</h2>
                <p className="text-xs text-muted-foreground">{m.rule}</p>
              </div>
              <span className="surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-xs font-bold">
                {uiText("لحد")} <span dir="ltr">10,000</span>
                <img src={GRAM_ICON} alt="GRAM" className="h-4 w-4 rounded-full" />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="surface-strong rounded-2xl px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">{uiText("نقاطك")}</p>
                <p dir="ltr" className="font-display text-lg font-extrabold tabular-nums">
                  {c.myScore}
                </p>
              </div>
              <div className="surface-strong rounded-2xl px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">{uiText("ترتيبك")}</p>
                <p className="font-display text-lg font-extrabold">
                  {c.myRank ? `#${c.myRank}` : uiText("لسه بره")}
                </p>
              </div>
            </div>

            <div className="flex flex-col">
              {c.board.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  {uiText("لسه مفيش مشاركين، كن أول واحد")}
                </p>
              )}
              {c.board.map((b) => (
                <div
                  key={b.rank}
                  className={`flex items-center gap-3 rounded-2xl px-2.5 py-2 ${b.me ? "bg-accent/15" : ""}`}
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold ${
                      b.rank === 1 ? "bg-accent text-accent-foreground" : "bg-foreground/5"
                    }`}
                  >
                    {b.rank}
                  </span>
                  {b.photo ? (
                    <img
                      src={b.photo}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent/20 font-display text-sm font-extrabold">
                      {(b.name.replace(/^@/, "").trim()[0] ?? uiText("؟")).toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-display text-sm font-bold">
                    {b.name}
                    {b.me ? uiText(" (أنت)") : ""}
                  </span>
                  <span dir="ltr" className="shrink-0 text-xs text-muted-foreground">
                    {CONTEST_SPLIT[b.rank - 1]}%
                  </span>
                  <span className="shrink-0 text-end">
                    <span dir="ltr" className="font-display text-sm font-extrabold tabular-nums">
                      {b.score}
                    </span>
                    <span className="block text-[10px] leading-none text-muted-foreground">
                      {m.unit}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {contests.length > 0 && (
        <p className="px-2 text-center text-xs leading-relaxed text-muted-foreground">
          الجوائز تتوزع تلقائيًا في نهاية كل أسبوعين على أول 10، والأول بياخد {CONTEST_SPLIT[0]}% من
          جائزة مسابقته.
        </p>
      )}
    </ZroPage>
  );
}
