import { createFileRoute, redirect } from "@tanstack/react-router";
import { getAppConfig } from "@/factory/runtime";
import GamesHub from "@/components/zro/GamesHub";

export const Route = createFileRoute("/games")({
  beforeLoad: () => {
    if (!getAppConfig().gamesEnabled) throw redirect({ to: "/" });
  },
  component: GamesHub,
  head: () => ({
    meta: [
      { title: `Games — ${getAppConfig().name}` },
      { name: "description", content: "Light games with a small mining reward." },
    ],
  }),
});
