import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  step?: number;
  total?: number;
  percent?: number;
  onBack?: (() => void) | null;
  children: ReactNode;
};

/** Funnel chrome: back arrow, "Step X of N", "% done", progress bar, footer links. */
export function FunnelShell({ step, total, percent, onBack, children }: Props) {
  return (
    <div className="flex min-h-dvh flex-col bg-cream text-ink">
      <header className="sticky top-0 z-10 bg-cream/95 backdrop-blur supports-[backdrop-filter]:bg-cream/80">
        <div className="mx-auto w-full max-w-md px-5 pt-4 pb-3">
          <div className="flex h-8 items-center gap-2 text-sm">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="-ml-2 grid size-9 place-items-center rounded-full text-ink hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-gold-deep"
              >
                <ChevronLeft className="size-5" />
              </button>
            ) : null}
            {step !== undefined && total !== undefined ? (
              <span className="font-medium">
                Step {step} of {total}
              </span>
            ) : null}
            {percent !== undefined ? (
              <span className="ml-auto tabular-nums text-ink-soft">{percent}% done</span>
            ) : null}
          </div>
          {percent !== undefined ? (
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-gold-deep transition-[width] duration-500 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : null}
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 pt-4 pb-10">{children}</main>
      <footer className="mx-auto flex w-full max-w-md justify-center gap-6 px-5 pb-8 text-sm text-ink-soft">
        <Link to="/legal" className="underline underline-offset-4 hover:text-ink">
          Legal notice
        </Link>
        <Link to="/privacy" className="underline underline-offset-4 hover:text-ink">
          Privacy Policy
        </Link>
      </footer>
    </div>
  );
}

export function Heading({
  eyebrow,
  title,
  sub,
}: {
  eyebrow?: string | undefined;
  title: string;
  sub?: string | undefined;
}) {
  return (
    <div className="mb-6">
      {eyebrow ? (
        <p className="mb-1 text-sm font-semibold tracking-wide text-gold-deep">{eyebrow}</p>
      ) : null}
      <h1 className="font-display text-[1.9rem] leading-[1.12] font-semibold tracking-tight text-balance">
        {title}
      </h1>
      {sub ? <p className="mt-2 text-base text-ink-soft">{sub}</p> : null}
    </div>
  );
}

export function PrimaryButton({
  children,
  disabled,
  loading,
  onClick,
  type = "button",
}: {
  children: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className="flex min-h-tap w-full items-center justify-center rounded-2xl bg-evergreen px-6 text-lg font-semibold text-cream shadow-[0_3px_0_var(--brand-evergreen-deep)] transition active:translate-y-px active:shadow-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-deep"
    >
      {children}
    </button>
  );
}

export function TextLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto block py-2 text-base font-medium underline underline-offset-4 decoration-1 hover:text-evergreen"
    >
      {children}
    </button>
  );
}
