import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Trophy, Users, Tv } from "lucide-react";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { initData } from "@/hooks/use-zro";
import { GRAM_ICON } from "@/lib/zro-assets";
import { CONTEST_SPLIT } from "@/lib/hor-economy";
import { zroContests } from "@/lib/zro.functions";

export const Route = createFileRoute("/contests")({
  component: ContestsPage,
  head: () => ({
    meta: [
      { title: "المسابقات — ZRO" },
      { name: "description", content: "مسابقتين كل أسبوعين بجوائز لحد 10,000 GRAM: أفضل الداعين وأكتر مشاهدين إعلانات." },
    ],
  }),
});

function useCountdown(endsAt?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);
  if (!endsAt) return "";
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d > 0 ? `${d} يوم و${h} ساعة` : `${h} ساعة`;
}

function ContestsPage() {
  const q = useQuery({ queryKey: ["hor-contests"], queryFn: () => zroContests({ data: { initData: initData() } }) });
  const contests = q.data ?? [];
  const endsAt = contests[0]?.endsAt;
  const left = useCountdown(endsAt);
  const meta = {
    invites: { icon: Users, title: "مسابقة الدعوات", rule: "النقطة بتتحسب بس لما اللي دعوته يدفع رسوم التفعيل 0.08 GRAM فعلًا." },
    ads: { icon: Tv, title: "مسابقة الإعلانات", rule: "النقطة بتتحسب بس للإعلان اللي ضغطت عليه بنفسك." },
  } as const;

  return (
    <ZroPage>
      <div className="bg-premium flex flex-col items-center gap-1 rounded-[28px] p-5 text-center">
        <Trophy className="h-10 w-10" />
        <p className="font-display text-2xl font-extrabold">مسابقتين كل أسبوعين</p>
        <p className="text-xs">جوائز لحد <b dir="ltr">10,000</b> GRAM من صندوق الدفع (10% من أرباح الفترة)، تتوزع تلقائيًا على أول 10.</p>
        {left && <p className="mt-1 rounded-full bg-background/60 px-3 py-1 font-display text-sm font-bold">فاضل {left}</p>}
      </div>

      {q.isLoading && <p className="text-center text-sm text-muted-foreground">…</p>}
      {contests.map((c) => {
        const m = meta[c.kind];
        return (
          <Section key={c.kind} title={m.title}>
            <div className="surface flex flex-col gap-3 rounded-[24px] p-4">
              <div className="flex items-center gap-3">
                <m.icon className="h-8 w-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">{m.rule}</p>
                  <p className="font-display text-sm font-bold">
                    الجائزة المتوقعة دلوقتي: <span dir="ltr">{c.prizeEstimate}</span>
                    <img src={GRAM_ICON} alt="GRAM" className="mx-1 inline h-4 w-4 rounded-full" /> GRAM
                  </p>
                </div>
              </div>
              <div className="flex flex-col divide-y divide-border">
                {c.board.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">لسه مفيش مشاركين، كن أول واحد</p>}
                {c.board.map((b) => (
                  <div key={b.rank} className={`flex items-center gap-3 py-2 ${b.me ? "font-extrabold" : ""}`}>
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-foreground/5 font-display text-sm font-bold">{b.rank}</span>
                    <span className="min-w-0 flex-1 truncate font-display text-sm font-bold">{b.name}{b.me ? " (أنت)" : ""}</span>
                    <span dir="ltr" className="text-xs text-muted-foreground">{CONTEST_SPLIT[b.rank - 1]}%</span>
                    <span dir="ltr" className="font-display text-sm font-extrabold tabular-nums">{b.score}</span>
                  </div>
                ))}
              </div>
              <p className="text-center text-xs text-muted-foreground">
                نقاطك: <b className="text-foreground">{c.myScore}</b>
                {c.myRank ? <> · ترتيبك <b className="text-foreground">#{c.myRank}</b></> : " · لسه بره الترتيب"}
              </p>
            </div>
          </Section>
        );
      })}
    </ZroPage>
  );
}
