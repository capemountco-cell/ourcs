import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { Footer } from "@/components/site/Footer";

/** Layout for the help and legal pages. */
export function Prose({
  title,
  updated,
  children,
}: {
  title: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-cream text-ink">
      <header className="bg-navy px-5 py-4">
        <Link to="/" aria-label="Home">
          <Logo className="mx-auto w-14 text-gold" />
        </Link>
      </header>
      <main className="mx-auto min-h-[70dvh] max-w-2xl px-6 py-12 [&_a]:underline [&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        {updated ? <p className="text-sm text-ink-soft">Last updated {updated}</p> : null}
        {children}
      </main>
      <Footer />
    </div>
  );
}
