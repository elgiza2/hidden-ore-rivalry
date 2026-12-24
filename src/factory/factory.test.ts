import { describe, expect, it } from "vitest";
import { VERIFY_FEE_GRAM } from "@/lib/hor-economy";
import { VERIFICATION_FEE_GRAM } from "@/lib/verification";
import { DAY1_SLUGS, FACTORY_APPS, FACTORY_PAY_TO } from "./apps";
import { communityPostMarkdown, communityPostsFor } from "./community-posts";
import { containsEmoji } from "./emoji";
import { withdrawalProofButtons, withdrawalProofCaption, withdrawalProofSvg } from "./proof-image";
import { getAppConfig, miniAppUrl, payoutMnemonicFromEnv } from "./runtime";
import { brandedServers } from "./servers";
import { crossAppTasks } from "./tasks";

describe("factory defaults", () => {
  it("keeps Bo as the default app and mining open with no verification fee", () => {
    expect(getAppConfig().slug).toBe("bo");
    expect(getAppConfig().name).toBe("Bo");
    expect(VERIFY_FEE_GRAM).toBe(0);
    expect(VERIFICATION_FEE_GRAM).toBe(0);
    expect(getAppConfig().payTo).toBe(FACTORY_PAY_TO);
    expect(getAppConfig().verificationFeeTon).toBe(0);
    expect(getAppConfig().gamesEnabled).toBe(false);
    expect(getAppConfig().giftGram).toBe(3000);
    expect(getAppConfig().withdrawalFeeGram).toBe(5);
    expect(getAppConfig().withdrawalServerGram).toBe(5);
    expect(getAppConfig().dbSchema).toBe("public");
  });
  it("ships three distinct Day 1 configs with unique names, palettes, and servers", () => {
    const apps = DAY1_SLUGS.map((s) => FACTORY_APPS[s]!);
    expect(new Set(apps.map((a) => a.name)).size).toBe(3);
    expect(new Set(apps.map((a) => a.theme.themeColor)).size).toBe(3);
    expect(new Set(apps.map((a) => a.servers.s1?.name)).size).toBe(3);
    expect(new Set(apps.map((a) => a.servers.s1?.priceGram)).size).toBe(3);
    for (const app of apps) {
      expect(app.payTo).toBe(FACTORY_PAY_TO);
      expect(app.monetag.enabled).toBe(true);
      expect(app.monetag.zone).toBe("8586235");
      expect(app.proofStyle).toBe("image-ar");
      expect(app.gamesEnabled).toBe(true);
      expect(app.verificationFeeTon).toBeGreaterThanOrEqual(0.05);
      expect(app.verificationFeeTon).toBeLessThanOrEqual(0.09);
      expect(app.giftGram).toBe(0);
      expect(app.withdrawalFeeGram).toBe(0);
      expect(app.withdrawalServerGram).toBe(0);
    }
    expect(FACTORY_APPS.nile!.dbSchema).toBe("nile_mine");
    expect(FACTORY_APPS.sahara!.dbSchema).toBe("sahara_mine");
    expect(FACTORY_APPS.cedar!.dbSchema).toBe("cedar_mine");
    expect(FACTORY_APPS.nile!.communityChat).toBe("@ggrmini");
    expect(FACTORY_APPS.sahara!.communityChat).toBe("@noveoi");
    expect(FACTORY_APPS.cedar!.communityChat).toBe("@adeyiio");
    expect(FACTORY_APPS.nile!.botUsername).toBe("OrbitPawsBot");
    expect(FACTORY_APPS.sahara!.botUsername).toBe("Notmineriobot");
    expect(FACTORY_APPS.cedar!.botUsername).toBe("Adeyappbot");
    expect(FACTORY_APPS.nile!.withdrawalsChannel).toBe("https://t.me/+woJ49mwdo7oxNDU0");
    expect(FACTORY_APPS.sahara!.withdrawalsChannel).toBe("https://t.me/+GxL2kLV-2VY1MGNk");
    expect(FACTORY_APPS.cedar!.withdrawalsChannel).toBe("https://t.me/+cF1UGs-IqyNkNzhk");
  });
});

describe("cross-app tasks", () => {
  it("lists every other registered Mini App and never the current one", () => {
    const tasks = crossAppTasks("nile");
    expect(tasks.some((t) => t.slug === "nile")).toBe(false);
    expect(tasks.map((t) => t.slug).sort()).toEqual(["bo", "cedar", "sahara"]);
    expect(tasks.every((t) => t.url.includes("startapp=home"))).toBe(true);
  });
});

describe("30-day community posts", () => {
  it("builds 30 Arabic posts with an Open App button and zero emoji", () => {
    for (const slug of ["bo", ...DAY1_SLUGS]) {
      const posts = communityPostsFor(FACTORY_APPS[slug]!);
      expect(posts).toHaveLength(30);
      const md = communityPostMarkdown(FACTORY_APPS[slug]!);
      expect(containsEmoji(md)).toBe(false);
      expect(posts[0]!.buttonLabel).toBe("Open App");
      expect(posts[0]!.captionHtml).toContain("<b>");
      if (slug !== "bo") expect(/[\u0600-\u06FF]/.test(md)).toBe(false);
    }
  });
});

describe("withdrawal proof image copy", () => {
  it("puts NEW WITHDRAWAL and the username on the image, with two emoji-free English buttons", () => {
    const app = FACTORY_APPS.nile!;
    const svg = withdrawalProofSvg("@nileuser", app);
    expect(svg).toContain("NEW WITHDRAWAL");
    expect(svg).toContain("@nileuser");
    expect(containsEmoji(svg)).toBe(false);
    expect(/[\u0600-\u06FF]/.test(svg)).toBe(false);
    const caption = withdrawalProofCaption(0.01, "@nileuser", new Date("2026-12-24T15:00:00Z"));
    expect(caption).toContain("NEW WITHDRAWAL");
    expect(containsEmoji(caption)).toBe(false);
    expect(/[\u0600-\u06FF]/.test(caption)).toBe(false);
    const buttons = withdrawalProofButtons("abc123", miniAppUrl("home", "nile"), app.name);
    expect(buttons.inline_keyboard[0]).toHaveLength(2);
    expect(buttons.inline_keyboard[0]![0]!.text).toBe("View Transaction");
    expect(buttons.inline_keyboard[0]![0]!.url).toContain("tonviewer.com/transaction/abc123");
    expect(buttons.inline_keyboard[0]![1]!.text).toBe("Open Nile Mine");
    expect(containsEmoji(JSON.stringify(buttons))).toBe(false);
  });
});

describe("payout mnemonic env", () => {
  it("reads WITHDRAWAL_WALLET_MNEMONIC first and never needs a hardcoded phrase", () => {
    expect(
      payoutMnemonicFromEnv({
        WITHDRAWAL_WALLET_MNEMONIC: "one two",
        PAYOUT_WALLET_MNEMONIC: "three four",
      }),
    ).toBe("one two");
    expect(payoutMnemonicFromEnv({ PAYOUT_WALLET_MNEMONIC: "three four" })).toBe("three four");
    expect(payoutMnemonicFromEnv({})).toBe("");
  });
});

describe("branded servers", () => {
  it("keeps Bo economy ids and overlays Day 1 names", () => {
    const bo = brandedServers("bo");
    expect(bo.find((s) => s.id === "s0")?.priceGram).toBe(0);
    const nile = brandedServers("nile");
    expect(nile.find((s) => s.id === "s1")?.name).toBe("Delta Server");
    expect(nile.find((s) => s.id === "s1")?.ratePerHour).toBe(
      bo.find((s) => s.id === "s1")?.ratePerHour,
    );
  });
});
