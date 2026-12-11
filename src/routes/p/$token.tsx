import { createFileRoute, Link } from "@tanstack/react-router";

import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/p/$token")({
  head: () => ({
    meta: [{ title: `Your preview · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: PreviewStub,
});

// Stage 4 builds the preview page (poster, characters, story, pricing, checkout).
function PreviewStub() {
  return (
    <main className="grid min-h-dvh place-items-center bg-cream px-6 text-center text-ink">
      <div className="max-w-sm">
        <p className="text-sm font-semibold tracking-wide text-gold-deep uppercase">Preview</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Your preview is on its way</h1>
        <p className="mt-3 text-ink-soft">
          The preview page with your poster, characters and story outline arrives in the next build
          stage.
        </p>
        <Link to="/create" className="mt-6 inline-block underline underline-offset-4">
          Back to your answers
        </Link>
      </div>
    </main>
  );
}
