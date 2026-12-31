/** The home-screen icon of a business or school app: its first letters on its own colour. */
import { createFileRoute } from "@tanstack/react-router";
import { initialsIcon } from "@/lib/app-family.ts";
import { brandInfo } from "@/lib/app-family-server.ts";

export const Route = createFileRoute("/pwa/icon/$kind/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const kind = params.kind === "s" ? "s" : "b", slug = params.slug.toLowerCase();
        const info = /^[a-z0-9-]{1,80}$/.test(slug) ? await brandInfo(kind, slug) : null;
        const svg = initialsIcon(info?.name ?? (kind === "b" ? "Business" : "School"), info?.color ?? (kind === "b" ? "#15803D" : "#2563EB"));
        return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": `public, max-age=${info ? 86400 : 300}` } });
      },
      ANY: () => new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }),
    },
  },
});