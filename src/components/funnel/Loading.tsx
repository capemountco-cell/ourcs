import { Loader2 } from "lucide-react";

import { TextLink } from "./FunnelShell";

export function FunnelLoading() {
  return (
    <div
      className="grid min-h-dvh place-items-center bg-cream text-evergreen"
      role="status"
      aria-label="Loading"
    >
      <Loader2 className="size-8 animate-spin" />
    </div>
  );
}

export function FunnelError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-cream px-6 text-center text-ink">
      <div>
        <p className="font-display text-2xl font-semibold">We couldn't load your story</p>
        <p className="mt-2 text-ink-soft">{message}</p>
        <div className="mt-4">
          <TextLink onClick={onRetry}>Try again</TextLink>
        </div>
      </div>
    </div>
  );
}
