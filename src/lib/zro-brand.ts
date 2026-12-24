import { getAppConfig } from "@/factory/runtime";

export const APP_NAME = getAppConfig().name;
/** Deploy marker: shown in /101 and returned by the bot webhook GET health
    check, so a stale deploy is visible at a glance. Bump on payout/admin changes. */
export const APP_VERSION = "2026-12-21-bo-no-verification";
export const APP_SLUG = getAppConfig().slug;
