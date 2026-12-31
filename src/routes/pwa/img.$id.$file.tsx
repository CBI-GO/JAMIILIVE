/** The Jamii apps' home-screen icons (/pwa/img/onea/icon-512.png …), served from src/lib/app-icons.ts — no picture files to copy. */
import { createFileRoute } from "@tanstack/react-router";
import { APP_ICONS } from "@/lib/app-icons.ts";

export const Route = createFileRoute("/pwa/img/$id/$file")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const b64 = APP_ICONS[params.id]?.[params.file.replace(/\.png$/, "")];
        if (!b64) return new Response("Not found", { status: 404 });
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Response(bytes, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=604800" } });
      },
      ANY: () => new Response(null, { status: 405, headers: { allow: "GET, HEAD" } }),
    },
  },
});