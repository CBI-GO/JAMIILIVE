import type { RoutePath } from "@/router.tsx";

type Site = {
  name: string;
  tagline: string;
  nav: Array<{ label: string; to: RoutePath }>;
};

export const site: Site = {
  name: "Jamii",
  tagline:
    "Jamii — one connected platform for payments, commerce, social, live and services.",
  nav: [{ label: "Home", to: "/" }],
};
