import { getAppConfig } from "./runtime";

export const appGiftGram = (slug?: string) => getAppConfig(slug).giftGram;
export const appWithdrawalFeeGram = (slug?: string) => getAppConfig(slug).withdrawalFeeGram;
export const appWithdrawalServerGram = (slug?: string) => getAppConfig(slug).withdrawalServerGram;
export const isBoApp = (slug?: string) => getAppConfig(slug).slug === "bo";
