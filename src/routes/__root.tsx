import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useLocation,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import ThemeProvider from "@/components/providers/theme.tsx";
import RouteError from "@/components/route-error.tsx";
import { buttonVariants } from "@/components/ui/button.tsx";
import { Toaster } from "@/components/ui/sonner.tsx";
import { TooltipProvider } from "@/components/ui/tooltip.tsx";
import { site } from "@/lib/site.ts";
import { apiUrl } from "@/lib/api-url.ts";
import { shareMeta } from "@/lib/share-meta.ts";
import { baseOf, manifestHref } from "@/lib/app-family.ts";
import appCss from "@/index.css?url";
import LegacyApp from "@/legacy-app.tsx";

const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@100..900&family=Noto+Serif:ital,wght@0,100..900;1,100..900&display=swap";

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  // The title, words and picture of the first page somebody opens (WhatsApp, Google). Asked once, on the website server.
  loader: ({ location }) => shareMeta(location.pathname),
  staleTime: Infinity,
  // Each app's own part of the address (/x/onea/…) gets that app's manifest from the first byte, so the phone can
  // offer it for install straight away (src/lib/app-family.ts).
  head: (ctx) => {
    const splat = (ctx.matches as Array<{ params?: unknown }>).map((m) => (m.params as { _splat?: string } | undefined)?._splat).find((x) => typeof x === "string");
    const path = `/${splat ?? ""}`;
    const app = baseOf(path), b = app?.id.match(/^([bs]):(.+)$/);
    const m = ctx.loaderData, card = m ? (m.image ?? `${m.origin}/og.png`) : null;
    return {
    meta: [
      ...(m && card ? [
        { property: "og:site_name", content: "Jamii" }, { property: "og:type", content: m.kind === "product" ? "website" : m.kind }, { property: "og:title", content: m.title }, { property: "og:description", content: m.description }, { property: "og:url", content: m.url }, { property: "og:image", content: card }, { property: "og:locale", content: "en_KE" },
        { name: "twitter:card", content: "summary_large_image" }, { name: "twitter:title", content: m.title }, { name: "twitter:description", content: m.description }, { name: "twitter:image", content: card },
        ...(m.index ? [] : [{ name: "robots", content: "noindex" }]), ...(m.ld ? [{ "script:ld+json": { "@context": "https://schema.org", ...m.ld } }] : []),
      ] : []),
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" },
      { name: "theme-color", content: "#F26A12" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Jamii" },
      { title: m ? (/Jamii/.test(m.title) ? m.title : `${m.title} | Jamii`) : site.name },
      { name: "description", content: m?.description ?? site.tagline },
    ],
    links: [
      ...(m?.index ? [{ rel: "canonical", href: m.url }] : []),
      { rel: "icon", href: "/favicon.ico" },
      { rel: "manifest", href: manifestHref(app?.id ?? "jamii") },
      { rel: "apple-touch-icon", href: b ? `/pwa/icon/${b[1]}/${b[2]}?png=180` : app && app.id !== "jamii" ? `/pwa/img/${app.id}/apple-180.png` : "/icons/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: FONTS_HREF },
      { rel: "stylesheet", href: appCss },
    ],
    // The browser offers to install only once, often before the app has loaded. Keep the offer for the Install button.
    scripts: [{ children: `window.__JAMII_API__=${JSON.stringify(apiUrl())}` }, { children: "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__ttInstall=e;dispatchEvent(new Event('tt:install'))})" }],
    };
  },
  errorComponent: RootRouteError,
  notFoundComponent: NotFound,
  component: RootComponent,
  shellComponent: RootDocument,
});

function RootComponent() {
  return (
    <>
      {/* Jamii's own app is mounted once, here, so moving between Home and other screens (or pressing Back)
          never restarts it. Restarting it made the screen flash and re-ran the PIN lock and start-up redirects. */}
      <LegacyApp />
      <Outlet />
    </>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <TooltipProvider>
            <Toaster />
            {children}
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootRouteError(props: ErrorComponentProps) {
  return (
    <div className="flex min-h-screen bg-background">
      <RouteError {...props} />
    </div>
  );
}

function NotFound() {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <meta name="robots" content="noindex" />
      <div className="text-center space-y-6">
        <div className="space-y-2">
          <h1 className="text-6xl font-bold text-muted-foreground">404</h1>
          <h2 className="text-2xl font-semibold">Page Not Found</h2>
        </div>
        <p className="text-lg text-muted-foreground max-w-md mx-auto">
          This page does not exist.
        </p>
        <div className="pt-4">
          <Link to="/" className={buttonVariants()}>
            Return to Home
          </Link>
        </div>
      </div>
    </div>
  );
}