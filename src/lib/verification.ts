/** Account verification fee removed (Hamza 2026-12-21): mining is open
 *  to every user with no 0.05 GRAM activation payment. The historical
 *  `verified` DB flag only records who paid before removal. */
export const VERIFICATION_FEE_GRAM = 0;
export function isVerificationExempt(_tgId:number, _username?:string|null, _ownerIds?:number[], _ownerUsernames?:string[], _adminIds:number[]=[]){
  return true;
}
export function verificationState(_verified:boolean, _exempt:boolean){
  return { required: false, verified: true, exempt: true, feeGram: 0, miningBlocked: false };
}
