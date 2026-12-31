import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import RouteError from "@/components/route-error.tsx";
import { routeTree, type FileRouteTypes } from "./routeTree.gen.ts";

export function getRouter() {
  const queryClient = new QueryClient();
  const router = createTanStackRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // An installed app is everything under "/x/jamii/". The usual setting takes the last slash away (a 307 to "/x/jamii"), which
    // is outside the app: Android then shows its bar with the address on top, at the start and after logging out.
    trailingSlash: "preserve",
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: RouteError,
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

/** Any route path without `$params`, for typing a `<Link to>` prop. */
export type RoutePath = Exclude<FileRouteTypes["to"], `${string}$${string}`>;
