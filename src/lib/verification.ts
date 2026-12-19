export const VERIFICATION_FEE_GRAM = 0.05;
export function isVerificationExempt(tgId:number, username:string|null|undefined, ownerIds:number[], ownerUsernames:string[], adminIds:number[]=[]){
  return ownerIds.includes(Number(tgId)) || adminIds.includes(Number(tgId)) || (!!username && ownerUsernames.includes(username.toLowerCase()));
}
export function verificationState(verified:boolean, exempt:boolean){
  return { required: !verified && !exempt, verified: !!verified, exempt: !!exempt, feeGram: VERIFICATION_FEE_GRAM, miningBlocked: !verified && !exempt };
}
