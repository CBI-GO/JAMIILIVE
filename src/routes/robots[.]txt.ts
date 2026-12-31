/** What search engines may read. Private screens also say "noindex" themselves. */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/robots.txt")({
  server: { handlers: { GET: ({ request }) => new Response(`User-agent: *\nDisallow: /admin\nDisallow: /merchant\nDisallow: /wallet\nDisallow: /chat\nDisallow: /login\nAllow: /\n\nSitemap: ${new URL(request.url).origin}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } }) } },
});
