import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Trophy } from "lucide-react";
import { toast } from "@/lib/notify";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { usePay } from "@/hooks/use-pay";
import InviteCard from "@/components/zro/InviteCard";
import { act, initData, useZro } from "@/hooks/use-zro";
import { GRAM_ICON } from "@/lib/zro-assets";
import { TASK_LISTING_GRAM, TASK_REWARD_GRAM } from "@/lib/hor-economy";
import { zroAddTask, zroClaimTask, zroInvites, zroTasks } from "@/lib/zro.functions";
import SponsoredTask from "@/components/zro/SponsoredTask";

export const Route = createFileRoute("/rewards")({
  component: FriendsPage,
  head: () => ({
    meta: [
      { title: "الأصدقاء — GRAM Miner" },
      { name: "description", content: "ادعُ أصدقاءك وكمّل المهام واجمع GRAM." },
      { property: "og:title", content: "الأصدقاء — GRAM Miner" },
      { property: "og:description", content: "ادعُ أصدقاءك وكمّل المهام واجمع GRAM." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Amount({ value }: { value: string }) {
  return (
    <span className="surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-sm font-bold">
      <span dir="ltr">{value}</span>
      <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
    </span>
  );
}

function FriendsPage() {
  const { set } = useZro();
  const qc = useQueryClient();
  const tasks = useQuery({ queryKey: ["zro-tasks"], queryFn: () => zroTasks({ data: { initData: initData() } }) });
  const inv = useQuery({ queryKey: ["zro-invites"], queryFn: () => zroInvites({ data: { initData: initData() } }) });
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  const open = (id: string, url: string) => {
    const tg = (window as any).Telegram?.WebApp;
    if (url.startsWith("https://t.me/") && tg?.openTelegramLink) tg.openTelegramLink(url); else window.open(url, "_blank");
    setOpened((o) => ({ ...o, [id]: true }));
  };
  const claim = async (id: string) => {
    const m = await act(() => zroClaimTask({ data: { initData: initData(), taskId: id } }));
    if (m) { set(m); qc.invalidateQueries({ queryKey: ["zro-tasks"] }); toast(`اتضاف ${TASK_REWARD_GRAM} GRAM`); }
  };
  const list = tasks.data ?? [];
  const todo = list.filter((t) => !t.done);
  const done = list.filter((t) => t.done);

  return (
    <ZroPage>
      <InviteCard link={`https://t.me/Ceyominibot?startapp=ref_${inv.data?.tg ?? (typeof window !== "undefined" ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id ?? "" : "")}`} count={inv.data?.count ?? 0} />

      <Link to="/contests" className="bg-hero pressable flex items-center gap-3 rounded-[24px] p-4">
        <Trophy className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-base font-extrabold">مسابقتين كل أسبوعين</span>
          <span className="block text-xs">جوائز لحد 10,000 GRAM لأفضل الداعين وأكتر مشاهدين إعلانات</span>
        </span>
      </Link>

      <Section title="المهام">
        <div className="surface flex flex-col divide-y divide-border rounded-[24px] px-3">
          <SponsoredTask />
          {todo.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">خلصت كل المهام</p>}
          {todo.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-3">
              <p className="min-w-0 flex-1 truncate font-display text-sm font-bold">{t.title}</p>
              <Amount value={`+${t.rewardGram}`} />
              {opened[t.id] ? (
                <button type="button" onClick={() => claim(t.id)} className="btn-glossy btn-success pressable rounded-full px-3 py-1.5 font-display text-sm font-bold">تحقق</button>
              ) : (
                <button type="button" onClick={() => open(t.id, t.url)} className="btn-glossy btn-invite pressable rounded-full px-3 py-1.5 font-display text-sm font-bold">ابدأ</button>
              )}
            </div>
          ))}
        </div>
        <AddTask />
      </Section>

      {done.length > 0 && (
        <Section title="المهام المنتهية">
          {done.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-[22px] border border-success/60 bg-success/15 p-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-success/30"><Check className="h-6 w-6 text-success" /></span>
              <p className="min-w-0 flex-1 truncate font-display text-sm font-bold">{t.title}</p>
              <Amount value={`+${t.rewardGram}`} />
            </div>
          ))}
        </Section>
      )}
    </ZroPage>
  );
}

const TASK_KEY = "zro_task_memo";

/** Paid 1 GRAM listing: pay from the wallet, then name the task and its link. */
function AddTask() {
  const { pay, busy, connected, connect } = usePay();
  const qc = useQueryClient();
  const [memo, setMemo] = useState<string | null>(() => (typeof window !== "undefined" ? localStorage.getItem(TASK_KEY) : null));
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const start = async () => {
    if (!connected) return connect();
    let m = "";
    const ok = await pay("T", TASK_LISTING_GRAM, "", (x) => { m = x; });
    if (ok) { localStorage.setItem(TASK_KEY, m); setMemo(m); }
  };
  const submit = async () => {
    if (!memo) return;
    const r = await act(() => zroAddTask({ data: { initData: initData(), memo, title, url } }));
    if (r) { localStorage.removeItem(TASK_KEY); setMemo(null); setTitle(""); setUrl(""); qc.invalidateQueries({ queryKey: ["zro-tasks"] }); toast.success("اتضافت مهمتك"); }
  };
  if (memo) return (
    <div className="surface mt-3 flex flex-col gap-2 rounded-[24px] p-3">
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="اسم المهمة" className="rounded-2xl bg-muted px-3 py-2 text-sm outline-none" />
      <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://t.me/..." className="rounded-2xl bg-muted px-3 py-2 text-sm outline-none" />
      <button type="button" onClick={submit} className="btn-glossy btn-success pressable rounded-full py-2 font-display text-sm font-bold">أضف المهمة</button>
    </div>
  );
  return (
    <button type="button" disabled={busy} onClick={start} className="surface pressable mt-3 flex w-full items-center gap-3 rounded-[24px] px-3 py-3">
      <span className="flex-1 text-start font-display text-sm font-bold">أضف مهمتك</span>
      <Amount value={String(TASK_LISTING_GRAM)} />
    </button>
  );
}
