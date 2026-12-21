import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "@tanstack/react-router";
/** Entry-offer popup: shown once per day on app entry while the real
 *  server-enforced entry price is available to this account. Prices in
 *  the copy are the exact amounts the server charges (see lib). */
export default function EntryOfferPopup({ eligible, title, body, cta, to, storageKey }: {
  eligible: boolean; title: string; body: string; cta: string; to: string; storageKey: string;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!eligible || pathname === "/101") return;
    const day = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem(storageKey) === day) return; } catch { /* show anyway */ }
    const id = setTimeout(() => setOpen(true), 1100);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible]);
  if (!open) return null;
  const close = () => {
    setOpen(false);
    try { localStorage.setItem(storageKey, new Date().toISOString().slice(0, 10)); } catch { /* ignore */ }
  };
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/60 p-5" onClick={close} dir="ltr">
      <div className="relative w-full max-w-sm rounded-3xl bg-background p-8 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Close" onClick={close} className="absolute top-3 end-3 grid h-9 w-9 place-items-center rounded-full bg-muted text-lg leading-none">×</button>
        <p className="font-display text-sm font-extrabold uppercase tracking-widest text-accent">Entry offer · up to 90% off</p>
        <h2 className="mt-3 font-display text-2xl font-extrabold leading-snug">{title}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
        <button type="button" onClick={() => { close(); navigate({ to: to as never }); }} className="btn-glossy btn-accent pressable mt-7 w-full rounded-full py-3.5 font-display text-lg font-bold">{cta}</button>
        <button type="button" onClick={close} className="mt-3 text-sm text-muted-foreground underline">Not now</button>
      </div>
    </div>
  );
}
