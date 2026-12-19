import { useEffect, useState } from "react";
import { X, Trophy } from "lucide-react";
import { useNavigate, useLocation } from "@tanstack/react-router";

const KEY = "bo_monthly_prize_popup";

/** App-open popup: monthly prize win, button to wallet. Once per session. */
export default function PrizePopup() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === "/wallet" || pathname === "/101") return;
    if (!sessionStorage.getItem(KEY)) {
      const id = setTimeout(() => setOpen(true), 600);
      return () => clearTimeout(id);
    }
  }, [pathname]);
  if (!open) return null;
  const close = () => { sessionStorage.setItem(KEY, "1"); setOpen(false); };
  const goWallet = () => { close(); navigate({ to: "/wallet" }); };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-5" onClick={close} dir="rtl">
      <div className="relative w-full max-w-sm rounded-3xl bg-background p-8 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="إغلاق" onClick={close} className="pressable absolute top-3 end-3 grid h-9 w-9 place-items-center rounded-full bg-muted">
          <X className="h-5 w-5" />
        </button>
        <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-accent/20">
          <Trophy className="h-10 w-10 text-accent" />
        </div>
        <h2 className="font-display text-2xl font-extrabold leading-snug">لقد فزت في الجائزة الشهرية</h2>
        <p className="mt-2 font-display text-4xl font-extrabold text-accent" dir="ltr">3000$</p>
        <button type="button" onClick={goWallet} className="btn-glossy btn-accent pressable mt-7 w-full rounded-full py-3.5 font-display text-lg font-bold">
          الذهاب إلى المحفظة
        </button>
      </div>
    </div>
  );
}
