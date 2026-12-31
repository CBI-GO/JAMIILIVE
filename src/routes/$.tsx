import { createFileRoute } from "@tanstack/react-router";

// Jamii's app is drawn once in src/routes/__root.tsx (so it never restarts); this route only claims the address.
export const Route = createFileRoute("/$")({
  component: () => null,
});