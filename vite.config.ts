import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  // every screen is drawn through src/say, which puts it in Kiswahili for those who chose it
  resolve: { alias: { "jamii-say": fileURLToPath(new URL("./src/say", import.meta.url)) }, tsconfigPaths: true, dedupe: ["react", "react-dom", "react-router-dom"] },
  server: { port: 5173, host: true },
  // the website server is one bundle, so the Cloud Run image needs no node_modules
  environments: { ssr: { resolve: { noExternal: true } } },
  plugins: [tailwindcss(), tanstackStart(), react({ jsxImportSource: "jamii-say" })],
});
