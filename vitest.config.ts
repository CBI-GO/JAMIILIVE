import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Two projects: "convex" (edge-runtime with convex-test) and "frontend" (jsdom with Testing Library).
// Keep tests hermetic: no real deployments and no network calls.
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { tsconfigPaths: true },
        test: {
          name: "convex",
          include: ["convex/**/*.test.ts"],
          environment: "edge-runtime",
          server: { deps: { inline: ["convex-test"] } },
        },
      },
      {
        plugins: [react()],
        resolve: { tsconfigPaths: true },
        test: {
          name: "frontend",
          include: ["src/**/*.test.{ts,tsx,js,jsx}"],
          environment: "jsdom",
          setupFiles: ["src/vitest.setup.ts"],
        },
      },
    ],
  },
});
