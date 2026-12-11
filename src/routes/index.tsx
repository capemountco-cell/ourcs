import { createFileRoute, Link } from "@tanstack/react-router";

import { Logo } from "@/components/Logo";
import { BRAND_NAME } from "@/lib/brand";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${BRAND_NAME} · A Christmas movie starring the people you love` },
      {
        name: "description",
        content:
          "Answer a few questions and we'll make an animated Christmas movie about your family.",
      },
    ],
  }),
  component: Index,
});

// Minimal page until the full landing page (stage 7).
function Index() {
  return (
    <main className="grid min-h-dvh place-items-center bg-navy px-6 text-center text-cream">
      <div className="max-w-md">
        <Logo className="mx-auto w-44 text-gold" />
        <h1 className="mt-3 font-display text-4xl leading-tight font-semibold">
          A Christmas movie starring the people you love
        </h1>
        <p className="mt-4 text-cream/80">
          Tell us your story in a few minutes. We'll draw your characters and show you a preview
          before you pay anything.
        </p>
        <Link
          to="/create"
          className="mt-8 inline-flex min-h-tap items-center justify-center rounded-2xl bg-gold px-8 text-lg font-semibold text-navy"
        >
          Start your movie
        </Link>
      </div>
    </main>
  );
}
