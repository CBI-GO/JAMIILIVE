/** The home-screen manifest of each Jamii app (/pwa/app/onea) and of a business or school (/pwa/b/<slug>, /pwa/s/<slug>). */
import { createFileRoute } from "@tanstack/react-router";
import { appById, brandManifest, familyManifest } from "@/lib/app-family.ts";
import { brandInfo } from "@/lib/app-family-server.ts";

const answer = (m: Record<string, unknown>, seconds: number) =>
  new Response(JSON.stringify(m), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": `public, max-age=${seconds}` } });

export const Route = createFileRoute("/pwa/$kind/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const slug = params.slug.toLowerCase();
        if (params.kind === "app") {
          const app = appById(slug);
          return app ? answer(familyManifest(app), 3600) : new Response("Not found", { status: 404 });
        }
        if ((params.kind !== "b" && params.kind !== "s") || !/^[a-z0-9-]{1,80}$/.test(slug)) return new Response("Not found", { status: 404 });
        const info = await brandInfo(params.kind, slug);
        return answer(brandManifest(params.kind, slug, info), info ? 3600 : 60);
      },
      ANY: () => new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }),
    },
  },
});
