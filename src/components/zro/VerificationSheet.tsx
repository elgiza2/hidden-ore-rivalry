import { useEffect, useState } from "react";
import { X } from "lucide-react";
import ActivationCard from "./ActivationCard";
import { useZro } from "@/hooks/use-zro";

/** Dismissible entry sheet: asks existing/new unpaid users for the one-time
    0.05 GRAM verification. App stays fully usable; only mining is blocked. */
export default function VerificationSheet() {
  const { me } = useZro();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!me?.verification?.required) { setOpen(false); return; }
    const key = `bo_verify_sheet_${me.tgId}`;
    if (!sessionStorage.getItem(key)) setOpen(true);
  }, [me?.verification?.required, me?.tgId]);
  if (!open || !me?.verification?.required) return null;
  const close = () => { sessionStorage.setItem(`bo_verify_sheet_${me.tgId}`, "1"); setOpen(false); };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4" onClick={close}>
      <div className="relative w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Close" onClick={close} className="pressable absolute -top-3 end-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-background shadow">
          <X className="h-5 w-5" />
        </button>
        <ActivationCard onDone={close} />
      </div>
    </div>
  );
}
