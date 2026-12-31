import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { withErrorPage } from "@/lib/start-error-page.ts";

// The published app gets an HTML error page instead of Start's raw JSON.
// Security headers and the static files are added by server.mjs.
export default createServerEntry({
  async fetch(request, opts) {
    const response = await handler.fetch(request, opts);
    if (import.meta.env.DEV) return response;
    return withErrorPage(request, response);
  },
});
