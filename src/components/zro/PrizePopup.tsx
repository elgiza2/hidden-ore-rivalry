import { useEffect, useState } from "react";
import { X, Trophy } from "lucide-react";
import { useNavigate, useLocation } from "@tanstack/react-router";
import { useZro } from "@/hooks/use-zro";

/** App-open popup: monthly prize win, button to wallet. Shows to every
 *  user on every app open (Hamza 2026-12-21) — no session/storage gate,
 *  so nobody misses it because of an earlier dismissed session. */
export default function PrizePopup() {
  const { me } = useZro();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === "/wallet" || pathname === "/101") return;
    const id = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(id);
    // Only on mount (app open), not on every route change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Funded gate: never show the 3,000 prize popup unless the gift was
  // actually funded, activated and credited to this account.
  if (!open || !me?.giftGateActive || !me?.giftClaimed) return null;
  const close = () => { setOpen(false); };
  const goWallet = () => { close(); navigate({ to: "/wallet" }); };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-5" onClick={close} dir="ltr">
      <div className="relative w-full max-w-sm rounded-3xl bg-background p-8 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Close" onClick={close} className="pressable absolute top-3 end-3 grid h-9 w-9 place-items-center rounded-full bg-muted">
          <X className="h-5 w-5" />
        </button>
        <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-accent/20">
          <Trophy className="h-10 w-10 text-accent" />
        </div>
        <h2 className="font-display text-2xl font-extrabold leading-snug">You won the monthly prize</h2>
        <p className="mt-2 font-display text-4xl font-extrabold text-accent" dir="ltr">3000$</p>
        <button type="button" onClick={goWallet} className="btn-glossy btn-accent pressable mt-7 w-full rounded-full py-3.5 font-display text-lg font-bold">
          Go to Wallet
        </button>
      </div>
    </div>
  );
}
