import { describe,it,expect } from "vitest";
import { isVerificationExempt, verificationState } from "./verification";
describe("Bo verification",()=>{
 it("existing unpaid non-admin is asked and mining blocked",()=>{expect(verificationState(false,false)).toMatchObject({required:true,miningBlocked:true,feeGram:0.05})});
 it("paid user not asked",()=>{expect(verificationState(true,false).required).toBe(false)});
 it("owner/admin exempt",()=>{expect(isVerificationExempt(1,null,[1],[])).toBe(true);expect(isVerificationExempt(2,null,[],[],[2])).toBe(true);expect(verificationState(false,true).required).toBe(false)});
});
