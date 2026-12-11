import { Link } from "@tanstack/react-router";

import { Logo } from "@/components/Logo";
import { BRAND_NAME } from "@/lib/brand";
import { consent } from "@/lib/consent";

export function Footer() {
  const link = "hover:text-cream underline-offset-4 hover:underline";
  return (
    <footer className="border-t border-gold/30 bg-evergreen-deep px-6 py-12 text-sm text-cream/70">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-5">
        <Logo className="w-20 text-gold" />
        <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link to="/help" className={link}>
            Help
          </Link>
          <Link to="/legal" className={link}>
            Legal notice
          </Link>
          <Link to="/privacy" className={link}>
            Privacy
          </Link>
          <Link to="/terms" className={link}>
            Terms
          </Link>
          <button type="button" onClick={() => consent.reopen()} className={link}>
            Cookie settings
          </button>
        </nav>
      </div>
      <p className="mt-6 text-center text-xs text-cream/50">
        © {new Date().getFullYear()} {BRAND_NAME}. Examples on this site are illustrations, not
        customers.
      </p>
    </footer>
  );
}
