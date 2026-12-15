import { createFileRoute } from "@tanstack/react-router";
import MinePage from "@/components/zro/MinePage";

export const Route = createFileRoute("/")({
  component: MinePage,
  head: () => ({
    meta: [
      { title: "GRAM Miner — عدّن GRAM" },
      { name: "description", content: "عدّن GRAM بسيرفرات التعدين، اجمع تعدينك، واسحب على محفظتك." },
      { property: "og:title", content: "GRAM Miner — عدّن GRAM" },
      { property: "og:description", content: "عدّن GRAM بسيرفرات التعدين، اجمع تعدينك، واسحب على محفظتك." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});
