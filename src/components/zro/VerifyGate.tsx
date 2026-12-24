import { useState } from "react";
import { toast } from "@/lib/notify";
import { usePay } from "@/hooks/use-pay";
import { useZro } from "@/hooks/use-zro";
import { GRAM_ICON } from "@/lib/zro-assets";
import { getAppConfig } from "@/factory/runtime";

/** One-time factory verification card. Hidden on Bo, where mining stays open. */
export default function VerifyGate() {
  const { me } = useZro();
  const payer = usePay();
  const [busy, setBusy] = useState(false);
  const fee = getAppConfig().verificationFeeTon;
  if (!(fee > 0)) return null;
  if (me && !me.verification?.miningBlocked) return null;

  const pay = async () => {
    setBusy(true);
    const ok = await payer.pay("V", fee, "verify");
    if (ok) toast("Account verified, mining started");
    setBusy(false);
  };

  return (
    <div className="surface flex flex-col gap-3 rounded-[28px] p-5">
      <p className="font-display text-lg font-extrabold">Verify the account once</p>
      <p className="text-sm text-muted-foreground">
        Pay the verification fee from your wallet so the account is real. Mining and withdrawals
        unlock after that.
      </p>
      <button
        type="button"
        disabled={busy || payer.busy}
        onClick={pay}
        className="btn-glossy btn-accent pressable flex h-12 items-center justify-center gap-2 rounded-full font-display text-base font-extrabold disabled:opacity-60"
      >
        Pay <span dir="ltr">{fee}</span> TON
        <img src={GRAM_ICON} alt="GRAM" className="h-5 w-5 rounded-full" />
      </button>
    </div>
  );
}
