import { BRAND_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * The hand-lettered wordmark, drawn as a CSS mask so it takes the current text colour
 * (gold on navy, evergreen on cream). Size it with a width class; the ratio is fixed.
 */
export function Logo({ className }: { className?: string | undefined }) {
  return (
    <span
      role="img"
      aria-label={BRAND_NAME}
      className={cn("inline-block aspect-[800/783] bg-current", className)}
      style={{
        maskImage: "url(/brand/logo.png)",
        WebkitMaskImage: "url(/brand/logo.png)",
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
      }}
    />
  );
}
