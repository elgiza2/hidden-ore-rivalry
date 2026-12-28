import { FACTORY_APPS } from "./apps";
import { getAppConfig, miniAppUrl } from "./runtime";

export type CrossAppTask = {
  slug: string;
  title: string;
  url: string;
  chat_id: null;
  sort: number;
};

/** Open-app tasks for every other registered Mini App. Adding a slug to FACTORY_APPS
 *  automatically lists it in the other apps after the next tasks seed. */
export function crossAppTasks(currentSlug = getAppConfig().slug): CrossAppTask[] {
  return Object.values(FACTORY_APPS)
    .filter((app) => app.slug !== currentSlug)
    .map((app, i) => ({
      slug: app.slug,
      title: `Open ${app.name} — Mine GRAM`,
      url: miniAppUrl("home", app.slug),
      chat_id: null,
      sort: 20 + i,
    }));
}
