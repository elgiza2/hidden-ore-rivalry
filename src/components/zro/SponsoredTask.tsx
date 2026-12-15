import { createElement, useEffect, useRef, useState } from "react";
import { MousePointerClick } from "lucide-react";
import { toast } from "@/lib/notify";
import { ADSGRAM_BLOCKS } from "@/lib/ads";
import { AD_MILESTONE_ADS, AD_MILESTONE_GRAM, CHEST_ADS, CHEST_GRAM } from "@/lib/hor-economy";
import { GRAM_ICON } from "@/lib/zro-assets";
import { act, initData, useZro } from "@/hooks/use-zro";
import { zroAd } from "@/lib/zro.functions";

/** How many sponsored-ad task rows sit in the tasks list at once. */
const QUEUE_ROWS = 10;

/** AdsGram Task format is a web component (<adsgram-task>), never init/show.
    Completing the sponsor task inherently requires tapping it, so the reward
    event counts as click-verified and credits like a watched ad (server
    anti-farm limits still apply). Rows look exactly like normal tasks and
    there is no refresh button: a completed row disappears and a fresh one
    appears below it. */
export default function SponsoredTask() {
  const nextId = useRef(QUEUE_ROWS);
  const [rows, setRows] = useState<number[]>(() => Array.from({ length: QUEUE_ROWS }, (_, i) => i));
  const complete = (id: number) =>
    setRows((rs) => [...rs.filter((r) => r !== id), nextId.current++]);
  return (
    <>
      {rows.map((id, i) => (
        <SponsoredTaskRow key={id} mountDelay={Math.min(i, 9) * 350} onDone={() => complete(id)} />
      ))}
    </>
  );
}

function SponsoredTaskRow({ mountDelay, onDone }: { mountDelay: number; onDone: () => void }) {
  const { me, set } = useZro();
  const hostRef = useRef<HTMLElement | null>(null);
  const creditedRef = useRef(false);
  const [mounted, setMounted] = useState(mountDelay === 0);
  const [unavailable, setUnavailable] = useState(false);
  const [cycle, setCycle] = useState(0);

  // Sequential loading: rows mount their AdsGram component one after another
  // instead of all ten hammering the same block at once.
  useEffect(() => {
    if (mounted) return;
    const t = window.setTimeout(() => setMounted(true), mountDelay);
    return () => window.clearTimeout(t);
  }, [mounted, mountDelay]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onReward = () => {
      if (creditedRef.current) return;
      creditedRef.current = true;
      act(() => zroAd({ data: { initData: initData(), purpose: "task", clicked: true } }))
        .then((m) => { if (m) { set(m); toast(m.milestone ? `كملت ${AD_MILESTONE_ADS} إعلان وخدت ${AD_MILESTONE_GRAM} GRAM` : m.chest ? `فتحت الصندوق وخدت ${CHEST_GRAM} GRAM` : "اتحسبت المهمة الإعلانية"); } })
        .finally(() => window.setTimeout(onDone, 800));
    };
    const onUnavailable = () => setUnavailable(true);
    el.addEventListener("reward", onReward);
    el.addEventListener("onBannerNotFound", onUnavailable);
    el.addEventListener("onError", onUnavailable);
    return () => {
      el.removeEventListener("reward", onReward);
      el.removeEventListener("onBannerNotFound", onUnavailable);
      el.removeEventListener("onError", onUnavailable);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle, mounted]);

  // A task left in Done state fires no reward event — treat it as completed
  // so the row is replaced by the next one instead of sticking.
  useEffect(() => {
    if (!mounted || unavailable) return;
    const iv = window.setInterval(() => {
      const text = (hostRef.current as (HTMLElement & { shadowRoot?: ShadowRoot }) | null)?.shadowRoot?.textContent ?? "";
      if (/\bDone\b/.test(text) && !creditedRef.current) {
        creditedRef.current = true;
        window.clearInterval(iv);
        window.setTimeout(onDone, 800);
      }
    }, 2000);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, unavailable, cycle]);

  // No refresh button: an unavailable row quietly retries on its own.
  useEffect(() => {
    if (!unavailable) return;
    const t = window.setTimeout(() => { creditedRef.current = false; setUnavailable(false); setCycle((c) => c + 1); }, 60_000);
    return () => window.clearTimeout(t);
  }, [unavailable]);

  const progress = me?.adsToday ?? 0;
  // Same row as a normal task: icon, title, reward pill, start/claim button.
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-foreground/5">
        <MousePointerClick className="h-5 w-5 text-accent" />
      </span>
      {!mounted || unavailable ? (
        <>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold">مهمة إعلانية</p>
            <p className="truncate text-xs text-muted-foreground">{unavailable ? "مفيش مهمة دلوقتي، جرب بعد شوية" : "بتتحمل…"}</p>
          </div>
          <span className="btn-glossy btn-invite flex shrink-0 items-center justify-center rounded-full px-3 py-1.5 font-display text-sm font-bold opacity-50">ابدأ</span>
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            {createElement("adsgram-task", {
              key: cycle, ref: hostRef, "data-block-id": ADSGRAM_BLOCKS.task, "data-debug": "false",
              className: "block truncate font-display text-sm font-bold",
              style: { "--adsgram-task-font-size": "14px", "--adsgram-task-icon-size": "22px" },
            },
              createElement("span", { slot: "button", className: "btn-glossy btn-invite flex items-center justify-center rounded-full px-3 py-1.5" }, "ابدأ"),
              createElement("span", { slot: "claim", className: "btn-glossy btn-success flex items-center justify-center rounded-full px-3 py-1.5" }, "استلم"),
              createElement("span", { slot: "done", className: "surface flex items-center justify-center rounded-full px-3 py-1.5" }, "خلصت ✓"),
            )}
          </div>
          <span className="surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-sm font-bold" title={`كل ${CHEST_ADS} إعلانات مضغوطة تفتح الصندوق وتاخد ${CHEST_GRAM} GRAM`}>
            <span dir="ltr">{progress}/{CHEST_ADS}</span>
            <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
          </span>
        </>
      )}
    </div>
  );
}
