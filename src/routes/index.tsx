import { createFileRoute } from "@tanstack/react-router";
import MinePage from "@/components/zro/MinePage";
import { getAppConfig } from "@/factory/runtime";

export const Route = createFileRoute("/")({
  component: MinePage,
  head: () => ({
    meta: [
      { title: `${getAppConfig().name} — عدّن GRAM` },
      { name: "description", content: "Mine GRAM with mining servers, claim your earnings, and withdraw to your wallet." },
      { property: "og:title", content: `${getAppConfig().name} — عدّن GRAM` },
      { property: "og:description", content: "Mine GRAM with mining servers, claim your earnings, and withdraw to your wallet." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
