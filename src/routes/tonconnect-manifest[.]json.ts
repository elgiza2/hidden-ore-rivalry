import { createFileRoute } from "@tanstack/react-router";
import { getAppConfig } from "@/factory/runtime";

export const Route = createFileRoute("/tonconnect-manifest.json")({
  server: {
    handlers: {
      GET: async () => {
        const app = getAppConfig();
        const icon = app.iconPath.startsWith("http") ? app.iconPath : `${app.publicUrl}${app.iconPath}`;
        return Response.json({
          url: app.publicUrl,
          name: app.name,
          iconUrl: icon,
        });
      },
    },
  },
});
