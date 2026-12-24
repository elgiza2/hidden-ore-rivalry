import { getAppConfig } from "@/factory/runtime";

/** Bo stays at 0. Factory apps read verificationFeeTon from config. */
export function verificationFeeTon(slug?: string): number {
  const fee = getAppConfig(slug).verificationFeeTon;
  if (!(fee > 0)) return 0;
  if (fee < 0.05 || fee > 0.09) throw new Error("verificationFeeTon must be 0 or between 0.05 and 0.09");
  return fee;
}

export const VERIFICATION_FEE_GRAM = 0;

export function isVerificationExempt(
  _tgId: number,
  _username?: string | null,
  _ownerIds?: number[],
  _ownerUsernames?: string[],
  _adminIds: number[] = [],
) {
  return verificationFeeTon() <= 0;
}

export function verificationState(verified: boolean, exempt: boolean) {
  const feeGram = verificationFeeTon();
  if (feeGram <= 0) {
    return { required: false, verified: true, exempt: true, feeGram: 0, miningBlocked: false };
  }
  const ok = verified || exempt;
  return { required: !ok, verified: ok, exempt, feeGram, miningBlocked: !ok };
}
