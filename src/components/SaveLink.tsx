import { Check, Copy, Share2 } from "lucide-react";
import { useState } from "react";

/** "Keep this link" box: copy, or the share sheet where the browser has one. */
export function SaveLink({
  url,
  title = "Keep this link to come back to your preview",
  note = "Anyone with the link can see your preview, so share it only with people you trust.",
}: {
  url: string;
  title?: string | undefined;
  note?: string | undefined;
}) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="mt-6 rounded-2xl border-2 border-line bg-paper p-4 text-left">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-ink-soft">{note}</p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Link"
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
            onClick={() => void navigator.share({ title, url }).catch(() => {})}
            className="grid place-items-center rounded-xl border-2 border-evergreen px-3 text-evergreen"
          >
            <Share2 className="size-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
