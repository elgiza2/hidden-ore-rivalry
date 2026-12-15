import { createElement, useEffect, useRef, useState } from "react";
import { MousePointerClick, RefreshCw } from "lucide-react";
import { toast } from "@/lib/notify";
import { ADSGRAM_BLOCKS } from "@/lib/ads";
import { act, initData, useZro } from "@/hooks/use-zro";
import { zroAd } from "@/lib/zro.functions";

/** AdsGram Task format is a web component (<adsgram-task>), never init/show.
    Completing the sponsor task inherently requires tapping it, so the reward
    event counts as click-verified and credits like a watched ad. */
export default function SponsoredTask() {
  const { set } = useZro();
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
        .then((m) => { if (m) { set(m); toast("اتحسبت المهمة الإعلانية"); } });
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

  return (
    <div className="surface flex items-center gap-3 rounded-[24px] p-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-foreground/5">
        <MousePointerClick className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-bold">مهمة إعلانية</p>
        <p className="text-xs text-muted-foreground">
          {unavailable ? "مفيش مهمة إعلانية دلوقتي، جرب بعد شوية" : "كمّل مهمة الراعي وتتحسب إعلان مضغوط"}
        </p>
      </div>
      {unavailable ? (
        <button type="button" onClick={refresh} className="surface pressable flex items-center gap-1 rounded-full px-3 py-1.5 font-display text-sm font-bold">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      ) : (
        <>
          <button type="button" onClick={refresh} aria-label="مهمة تانية" className="surface pressable grid h-8 w-8 place-items-center rounded-full">
            <RefreshCw className="h-4 w-4" />
          </button>
          {createElement("adsgram-task", {
            key: cycle, ref: hostRef, "data-block-id": ADSGRAM_BLOCKS.task, "data-debug": "false",
            className: "shrink-0 text-[13px] font-extrabold",
            style: { "--adsgram-task-font-size": "13px", "--adsgram-task-icon-size": "20px" },
          },
            createElement("span", { slot: "button", className: "btn-glossy btn-invite rounded-full px-3 py-1.5" }, "ابدأ"),
            createElement("span", { slot: "claim", className: "btn-glossy btn-success rounded-full px-3 py-1.5" }, "استلم"),
            createElement("span", { slot: "done", className: "surface rounded-full px-3 py-1.5" }, "خلصت"),
          )}
        </>
      )}
    </div>
  );
}
