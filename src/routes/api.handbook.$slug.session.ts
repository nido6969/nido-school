import { createFileRoute } from "@tanstack/react-router";
import { handbookSession } from "@/server/handbook";

export const Route = createFileRoute("/api/handbook/$slug/session")({
  server: {
    handlers: {
      POST: ({ request, params }) => handbookSession(request, params.slug),
    },
  },
});
