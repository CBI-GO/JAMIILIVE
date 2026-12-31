/** The list of public pages for Google: the doors of Jamii, then products, shops, events, jobs, videos and stations. Examples are left out. */
import { createFileRoute } from "@tanstack/react-router";
import { apiUrl } from "@/lib/api-url.ts";
import { DOOR_PATHS } from "@/lib/share-meta.ts";

type Row = { id?: string; name?: string; company?: string; example?: boolean; is_example?: boolean; created_at?: string };
const LISTS: Array<[string, string, string]> = [["/market/items?limit=48", "items", "/market/item/"], ["/market/shops", "shops", "/market/shop/"], ["/social/events?tab=all", "items", "/events/"], ["/profiles/jobs", "jobs", "/jobs/"], ["/live/videos", "items", "/live/v/"], ["/live/home", "tv", "/live/c/"], ["/live/home", "radio", "/live/c/"]];
let kept: { at: number; paths: Array<[string, string?]> } | null = null;

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin, base = apiUrl();
        if (!kept || Date.now() - kept.at > 3_600_000) {
          const paths: Array<[string, string?]> = DOOR_PATHS.map((p) => [p]);
          for (const l of await Promise.all(LISTS.map(async ([from, key, to]) => {
            try { const r = await fetch(`${base}/api${from}`, { signal: AbortSignal.timeout(8_000) }), d = (await r.json()) as Record<string, Row[] | undefined>; return (d[key] ?? []).filter((x) => x.id && !x.example && !x.is_example && !/\(demo\)$/i.test(x.name ?? x.company ?? "") && x.name !== "Example TV").map((x): [string, string?] => [`${to}${x.id}`, x.created_at?.slice(0, 10)]); } catch { return []; }
          }))) paths.push(...l);
          kept = { at: Date.now(), paths };
        }
        return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${kept.paths.map(([p, at]) => `<url><loc>${origin}${p}</loc>${at ? `<lastmod>${at}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
      },
    },
  },
});
