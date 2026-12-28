import { describe,it,expect } from "vitest";
import { isVerificationExempt, verificationState, VERIFICATION_FEE_GRAM } from "./verification";
describe("Fero start-mining fee",()=>{
 it("unpaid user is asked 0.05 once and mining is blocked",()=>{expect(verificationState(false,false)).toMatchObject({required:true,miningBlocked:true,feeGram:0.05,verified:false})});
 it("paid user not asked",()=>{expect(verificationState(true,false)).toMatchObject({required:false,miningBlocked:false,verified:true})});
 it("nobody exempt, fee is exactly 0.05",()=>{expect(isVerificationExempt(2,null,[],[])).toBe(false);expect(VERIFICATION_FEE_GRAM).toBe(0.05)});
});
