import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Copy, Share2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Logo } from "@/components/Logo";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/p/$token")({
  head: () => ({
    meta: [{ title: `Your preview · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: PreviewStub,
});

// Stage 4 builds the full preview page (poster, characters, story, pricing, checkout).
// There is no email step: this link is how people get back to their preview.
function PreviewStub() {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(window.location.href), []);
  return (
    <main className="grid min-h-dvh place-items-center bg-cream px-6 text-center text-ink">
      <div className="w-full max-w-sm">
        <Logo className="mx-auto mb-6 w-28 text-evergreen" />
        <p className="text-sm font-semibold tracking-wide text-gold-deep uppercase">Preview</p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Your preview is ready</h1>
        <p className="mt-3 text-ink-soft">
          The full preview page with your poster, characters and story arrives in the next build
          stage.
        </p>
        <SaveLink url={url} />
        <Link to="/create" className="mt-6 inline-block underline underline-offset-4">
          Back to your answers
        </Link>
      </div>
    </main>
  );
}

/** "Keep this link" box: copy, or the share sheet where the browser has one. */
function SaveLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="mt-6 rounded-2xl border-2 border-line bg-paper p-4 text-left">
      <p className="font-semibold">Keep this link to come back to your preview</p>
      <p className="mt-1 text-sm text-ink-soft">
        Anyone with the link can see your preview, so share it only with people you trust.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Preview link"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-xl border border-line bg-cream px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(url).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            });
          }}
          className="flex items-center gap-1.5 rounded-xl bg-evergreen px-3 text-sm font-semibold text-cream"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
        {canShare ? (
          <button
            type="button"
            aria-label="Share link"
            onClick={() => void navigator.share({ title: "My movie preview", url }).catch(() => {})}
            className="grid place-items-center rounded-xl border-2 border-evergreen px-3 text-evergreen"
          >
            <Share2 className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
