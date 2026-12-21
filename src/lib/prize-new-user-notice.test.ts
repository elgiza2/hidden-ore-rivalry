import { describe, expect, it } from "vitest";
import {
  PRIZE_NEW_USER_BUTTON_TEXT,
  PRIZE_NEW_USER_CAPTION,
  PRIZE_NEW_USER_CUTOFF,
  PRIZE_NEW_USER_ID,
  PRIZE_NEW_USER_PHOTO_URL,
  PRIZE_NEW_USER_WALLET_URL,
  prizeNewUserMemo,
  prizeNewUserRecipients,
} from "./prize-new-user-notice";

describe("prize new-user notice (Bo)", () => {
  it("caption carries prize, 5 GRAM fee from own wallet, and server purchase", () => {
    expect(PRIZE_NEW_USER_CAPTION).toContain("monthly prize of 3000 GRAM");
    expect(PRIZE_NEW_USER_CAPTION).toContain("pay the 5 GRAM prize verification fee from your own wallet");
    expect(PRIZE_NEW_USER_CAPTION).toContain("buy a server for 5 GRAM or more");
  });
  it("one Claim Your Gift button to Wallet, prize photo on the app site", () => {
    expect(PRIZE_NEW_USER_BUTTON_TEXT).toBe("Claim Your Gift");
    expect(PRIZE_NEW_USER_WALLET_URL).toBe("https://hidden-ore-rivalry.lovable.app/wallet");
    expect(PRIZE_NEW_USER_PHOTO_URL).toBe("https://hidden-ore-rivalry.lovable.app/prize-3000.jpg");
  });
  it("dedupe: nobody twice, broadcast recipients excluded, cutoff after seal", () => {
    expect(PRIZE_NEW_USER_ID).toBe("prize-new-user-20261221");
    expect(prizeNewUserMemo(42)).toBe("prize-new-user-20261221:42");
    // 2 already got this notice, 3 got the original broadcast, dup 4 collapsed.
    expect(prizeNewUserRecipients([1, 2, 3, 4, 4], [2], [3])).toEqual([1, 4]);
    expect(prizeNewUserRecipients([], [], [])).toEqual([]);
    expect(Date.parse(PRIZE_NEW_USER_CUTOFF)).toBe(Date.parse("2026-12-20T19:07:00.000Z"));
  });
});
