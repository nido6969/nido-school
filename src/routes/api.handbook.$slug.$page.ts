import { createFileRoute } from "@tanstack/react-router";
import { handbookPage } from "@/server/handbook";

export const Route = createFileRoute("/api/handbook/$slug/$page")({
  server: {
    handlers: {
      GET: ({ request, params }) => handbookPage(request, params.slug, params.page),
    },
  },
});
