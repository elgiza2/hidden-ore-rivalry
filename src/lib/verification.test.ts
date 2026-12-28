import { describe, it, expect } from "vitest";
import { isVerificationExempt, verificationState, VERIFICATION_FEE_GRAM, verificationFeeTon } from "./verification";
import { FACTORY_APPS } from "@/factory/apps";

describe("Bo verification removed", () => {
  it("unpaid non-admin is not asked and mining is open", () => {
    expect(verificationState(false, false)).toMatchObject({
      required: false,
      miningBlocked: false,
      feeGram: 0,
      verified: true,
    });
  });
  it("paid user not asked", () => {
    expect(verificationState(true, false).required).toBe(false);
  });
  it("everyone exempt, fee is zero", () => {
    expect(isVerificationExempt(2, null, [], [])).toBe(true);
    expect(VERIFICATION_FEE_GRAM).toBe(0);
    expect(verificationFeeTon("bo")).toBe(0);
  });
});

describe("factory verification fees", () => {
  it("keeps Day 1 fees inside 0.05 to 0.09 and Bo at 0", () => {
    expect(FACTORY_APPS.bo!.verificationFeeTon).toBe(0);
    expect(FACTORY_APPS.nile!.verificationFeeTon).toBe(0.05);
    expect(FACTORY_APPS.sahara!.verificationFeeTon).toBe(0.07);
    expect(FACTORY_APPS.cedar!.verificationFeeTon).toBe(0.09);
    expect(verificationFeeTon("nile")).toBe(0.05);
  });
});
