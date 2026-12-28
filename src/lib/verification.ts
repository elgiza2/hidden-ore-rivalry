/** Start-mining fee: exactly 0.05 GRAM, once per account. Mining is
 *  blocked server-side until the verified flag records this payment. */
export const VERIFICATION_FEE_GRAM = 0.05;
export function isVerificationExempt(_tgId:number, _username?:string|null, _ownerIds?:number[], _ownerUsernames?:string[], _adminIds:number[]=[]) {
  return false;
}
export function verificationState(verified:boolean, _exempt:boolean) {
  return { required: !verified, verified, exempt: false, feeGram: VERIFICATION_FEE_GRAM, miningBlocked: !verified };
}
