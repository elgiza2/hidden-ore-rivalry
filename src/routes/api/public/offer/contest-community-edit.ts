import { createFileRoute } from "@tanstack/react-router";
// 1,000 GRAM contest removed by owner 2026-12-24.
export const Route = createFileRoute("/api/public/offer/contest-community-edit")({ server: { handlers: { POST: async () => Response.json({ ok: false, error: "contest removed" }, { status: 410 }) } } });
