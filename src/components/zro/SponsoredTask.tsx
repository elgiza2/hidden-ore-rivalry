import { createElement, useEffect, useRef, useState } from "react";
import { toast } from "@/lib/notify";
import { ADSGRAM_BLOCKS } from "@/lib/ads";
import { AD_MILESTONE_ADS, AD_MILESTONE_GRAM, TASK_REWARD_GRAM } from "@/lib/hor-economy";
import { GRAM_ICON } from "@/lib/zro-assets";
import { act, initData, useZro } from "@/hooks/use-zro";
import { zroAd } from "@/lib/zro.functions";

/** How many sponsored-ad task rows sit in the tasks list at once. */
const QUEUE_ROWS = 10;

/** AdsGram Task format is a web component (<adsgram-task>), never init/show.
    Completing the sponsor task inherently requires tapping it, so the reward
    event counts as click-verified and credits TASK_REWARD_GRAM like a normal
    task (server anti-farm limits still apply). The row is identical to a
    normal task row in rewards.tsx — title, +0.001 pill, ابدأ/تحقق button —
    and there is no refresh button: a completed row disappears and a fresh
    one appears below it. */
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
  const { set } = useZro();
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
        .then((m) => { if (m) { set(m); toast(m.milestone ? `كملت ${AD_MILESTONE_ADS} إعلان وخدت ${AD_MILESTONE_GRAM} GRAM` : `اتضاف ${TASK_REWARD_GRAM} GRAM`); } })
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

  // Identical to a normal task row (rewards.tsx): title flex-1, +0.001 pill,
  // ابدأ/تحقق button. The pill rides inside the AdsGram button/claim slots
  // so the visual order matches normal tasks exactly.
  const amount = createElement("span", { className: "surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-sm font-bold" },
    createElement("span", { dir: "ltr" }, `+${TASK_REWARD_GRAM}`),
    createElement("img", { src: GRAM_ICON, alt: "GRAM", className: "h-5 w-5 rounded-full" }),
  );
  const slot = (name: string, btnClass: string, label: string) =>
    createElement("span", { slot: name, className: "flex shrink-0 items-center gap-3" },
      amount,
      createElement("span", { className: `${btnClass} pressable rounded-full px-3 py-1.5 font-display text-sm font-bold` }, label),
    );
  return (
    <div className="flex items-center gap-3 py-3">
      {!mounted || unavailable ? (
        <>
          <p className="min-w-0 flex-1 truncate font-display text-sm font-bold">مهمة إعلانية</p>
          <span className="surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-sm font-bold">
            <span dir="ltr">+{TASK_REWARD_GRAM}</span>
            <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
          </span>
          <span className="btn-glossy btn-invite pressable rounded-full px-3 py-1.5 font-display text-sm font-bold opacity-50">ابدأ</span>
        </>
      ) : (
        <div className="min-w-0 flex-1">
          {createElement("adsgram-task", {
            key: cycle, ref: hostRef, "data-block-id": ADSGRAM_BLOCKS.task, "data-debug": "false",
            className: "block truncate font-display text-sm font-bold",
            style: { "--adsgram-task-font-size": "14px", "--adsgram-task-icon-size": "22px" },
          },
            slot("button", "btn-glossy btn-invite", "ابدأ"),
            slot("claim", "btn-glossy btn-success", "تحقق"),
            slot("done", "surface", "خلصت ✓"),
          )}
        </div>
      )}
    </div>
  );
}
