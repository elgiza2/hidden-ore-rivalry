import { describe,it,expect } from "vitest";
import { isVerificationExempt, verificationState, VERIFICATION_FEE_GRAM } from "./verification";
describe("Bo verification removed",()=>{
 it("unpaid non-admin is not asked and mining is open",()=>{expect(verificationState(false,false)).toMatchObject({required:false,miningBlocked:false,feeGram:0,verified:true})});
 it("paid user not asked",()=>{expect(verificationState(true,false).required).toBe(false)});
 it("everyone exempt, fee is zero",()=>{expect(isVerificationExempt(2,null,[],[])).toBe(true);expect(VERIFICATION_FEE_GRAM).toBe(0)});
});
