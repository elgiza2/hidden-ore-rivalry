import { createElement, useEffect, useRef, useState } from "react";
import { MousePointerClick, RefreshCw } from "lucide-react";
import { toast } from "@/lib/notify";
import { ADSGRAM_BLOCKS } from "@/lib/ads";
import { AD_MILESTONE_ADS, AD_MILESTONE_GRAM, CHEST_ADS, CHEST_GRAM } from "@/lib/hor-economy";
import { GRAM_ICON } from "@/lib/zro-assets";
import { act, initData, useZro } from "@/hooks/use-zro";
import { zroAd } from "@/lib/zro.functions";

/** AdsGram Task format is a web component (<adsgram-task>), never init/show.
    Completing the sponsor task inherently requires tapping it, so the reward
    event counts as click-verified and credits like a watched ad. */
export default function SponsoredTask() {
  const { me, set } = useZro();
  const hostRef = useRef<HTMLElement | null>(null);
  const creditedRef = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const [cycle, setCycle] = useState(0);
  const refresh = () => { creditedRef.current = false; setUnavailable(false); setCycle((c) => c + 1); };

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onReward = () => {
      if (creditedRef.current) return;
      creditedRef.current = true;
      act(() => zroAd({ data: { initData: initData(), purpose: "task", clicked: true } }))
        .then((m) => { if (m) { set(m); toast(m.milestone ? `كملت ${AD_MILESTONE_ADS} إعلان وخدت ${AD_MILESTONE_GRAM} GRAM` : m.chest ? `فتحت الصندوق وخدت ${CHEST_GRAM} GRAM` : "اتحسبت المهمة الإعلانية"); } });
      window.setTimeout(refresh, 1500);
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
  }, [cycle]);

  // A task left in Done state fires no reward event — detect and load the next.
  useEffect(() => {
    if (unavailable) return;
    const iv = window.setInterval(() => {
      const text = (hostRef.current as (HTMLElement & { shadowRoot?: ShadowRoot }) | null)?.shadowRoot?.textContent ?? "";
      if (/\bDone\b/.test(text)) { window.clearInterval(iv); window.setTimeout(refresh, 1000); }
    }, 2000);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unavailable, cycle]);

  useEffect(() => {
    if (!unavailable) return;
    const t = window.setTimeout(refresh, 60_000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unavailable]);

  const progress = me?.adsToday ?? 0;
  // Same row as a normal task: icon, title, reward pill, start/claim button.
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-foreground/5">
        <MousePointerClick className="h-5 w-5 text-accent" />
      </span>
      {unavailable ? (
        <>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold">مهمة إعلانية</p>
            <p className="truncate text-xs text-muted-foreground">مفيش مهمة دلوقتي، جرب بعد شوية</p>
          </div>
          <button type="button" onClick={refresh} className="btn-glossy btn-invite pressable flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 font-display text-sm font-bold">
            <RefreshCw className="h-3.5 w-3.5" /> تحديث
          </button>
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
          <button type="button" onClick={refresh} aria-label="مهمة تانية" title="مهمة تانية" className="surface pressable grid h-8 w-8 shrink-0 place-items-center rounded-full">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
