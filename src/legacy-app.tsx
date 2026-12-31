import { lazy, Suspense } from "react";
import { ClientOnly } from "@tanstack/react-router";

// Jamii's screens use browser storage on load, so they only run in the browser.
const LegacyRoot = lazy(() => import("./legacy-root.jsx"));

function Loading() {
  return <div className="min-h-screen bg-background" />;
}

export default function LegacyApp() {
  return (
    <ClientOnly fallback={<Loading />}>
      <Suspense fallback={<Loading />}>
        <LegacyRoot />
      </Suspense>
    </ClientOnly>
  );
}
