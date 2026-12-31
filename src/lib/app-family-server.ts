/** Server-side helpers for the app manifests (src/routes/pwa). */
import { apiUrl } from "@/lib/api-url.ts";

/** Name, colour and logo of a business or school, from the public API. Null when it cannot be found. */
export async function brandInfo(kind: "b" | "s", slug: string): Promise<{ name?: string; color?: string; logo?: string } | null> {
  const base = apiUrl();
  if (!base) return null;
  try {
    const r = await fetch(kind === "b" ? `${base}/api/brand/${encodeURIComponent(slug)}` : `${base}/api/portal/${encodeURIComponent(slug)}/info`, { headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    const d = (await r.json()) as { name?: string; color?: string; logo?: string; branding?: { color?: string; logo?: string } };
    return { name: d.name, color: d.color ?? d.branding?.color, logo: d.logo ?? d.branding?.logo };
  } catch {
    return null;
  }
}