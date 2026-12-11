import { createFileRoute } from "@tanstack/react-router";

import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: `Privacy · ${BRAND_NAME}` }] }),
  component: Page,
});

// Placeholder until the real policy text is written (stage 7).
function Page() {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl bg-cream px-6 py-16 text-ink">
      <h1 className="font-display text-3xl font-semibold">Privacy</h1>
      <p className="mt-4 text-ink-soft">
        This page will hold {BRAND_NAME}'s privacy policy before launch.
      </p>
    </main>
  );
}
