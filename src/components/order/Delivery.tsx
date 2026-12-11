import { Check, Copy, Download, Loader2, Star } from "lucide-react";
import { useEffect, useState } from "react";

import { api, ApiFailure } from "@/lib/api";
import type { DeliveryView } from "@/lib/api-types";

/** Stage 6/7: the finished movie, its downloads, the share link and the review form. */
export function Delivery({
  d,
  title,
  token,
  reviewed,
}: {
  d: DeliveryView;
  title: string;
  token: string;
  reviewed: boolean;
}) {
  const [small, setSmall] = useState(false);
  useEffect(() => setSmall(window.matchMedia("(max-width: 640px)").matches), []);
  const src = (small ? d.videoMobile : d.video) ?? d.video ?? d.videoMobile;
  return (
    <section className="mt-6 text-left">
      {src ? (
        <video
          controls
          playsInline
          preload="metadata"
          poster={d.poster ?? undefined}
          src={src}
          className="aspect-video w-full rounded-2xl bg-navy shadow-[0_18px_30px_-12px_rgba(10,20,40,0.5)]"
        >
          <track kind="captions" />
        </video>
      ) : null}
      <ShareLink url={d.shareUrl} title={title} />
      {d.downloads.length ? (
        <div className="mt-6 rounded-2xl bg-paper p-4 ring-1 ring-line">
          <h2 className="font-semibold">Downloads</h2>
          <p className="text-sm text-ink-soft">These links refresh each time you open this page.</p>
          <ul className="mt-3 space-y-2">
            {d.downloads.map((x) => (
              <li key={x.kind}>
                <a
                  href={x.url}
                  download
                  className="flex min-h-tap items-center justify-between gap-3 rounded-xl bg-cream px-4 ring-1 ring-line hover:ring-gold-deep"
                >
                  <span className="font-semibold">{x.label}</span>
                  <Download className="size-5 text-evergreen" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {reviewed ? (
        <p className="mt-6 rounded-2xl bg-paper p-4 text-center ring-1 ring-line">
          Thank you for your review!
        </p>
      ) : (
        <ReviewForm token={token} />
      )}
    </section>
  );
}

function ShareLink({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="mt-6 rounded-2xl bg-navy p-4 text-cream">
      <h2 className="font-semibold">Share the movie</h2>
      <p className="text-sm text-cream/80">
        This link plays the movie only. Your order and downloads stay private.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-h-tap min-w-0 flex-1 rounded-xl bg-navy-soft px-3 text-sm text-cream outline-none"
          aria-label="Share link"
        />
        <button
          type="button"
          onClick={() => {
            if (canShare) void navigator.share({ title, url }).catch(() => {});
            else
              void navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
          }}
          className="flex min-h-tap items-center gap-1.5 rounded-xl bg-gold px-4 font-semibold text-navy"
        >
          {copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          {canShare ? "Share" : copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function ReviewForm({ token }: { token: string }) {
  const [rating, setRating] = useState(0);
  const [f, setF] = useState({ author: "", relation: "", title: "", body: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const ok = rating > 0 && f.author.trim() && f.body.trim().length >= 10;
  const field =
    "mt-1 w-full rounded-xl border-2 border-line bg-cream px-3 py-2 outline-none focus:border-gold-deep";

  if (state === "done")
    return (
      <p className="mt-6 rounded-2xl bg-paper p-4 text-center ring-1 ring-line">
        Thank you! Your review will appear once we've checked it.
      </p>
    );
  return (
    <form
      className="mt-6 rounded-2xl bg-paper p-4 ring-1 ring-line"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        setState("busy");
        setError("");
        api
          .review({ token, rating, ...f })
          .then(() => setState("done"))
          .catch((x: unknown) => {
            setError(x instanceof ApiFailure ? x.message : "That didn't send. Please try again.");
            setState("idle");
          });
      }}
    >
      <h2 className="font-semibold">How did we do?</h2>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)}
            className="p-1"
          >
            <Star
              className={`size-7 ${n <= rating ? "fill-gold text-gold-deep" : "text-line"}`}
              aria-hidden
            />
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          Your first name
          <input
            className={field}
            maxLength={60}
            value={f.author}
            onChange={(e) => setF({ ...f, author: e.target.value })}
          />
        </label>
        <label className="block text-sm font-semibold">
          Made for (optional)
          <input
            className={field}
            maxLength={60}
            placeholder="My wife, our kids…"
            value={f.relation}
            onChange={(e) => setF({ ...f, relation: e.target.value })}
          />
        </label>
      </div>
      <label className="mt-3 block text-sm font-semibold">
        Headline (optional)
        <input
          className={field}
          maxLength={100}
          value={f.title}
          onChange={(e) => setF({ ...f, title: e.target.value })}
        />
      </label>
      <label className="mt-3 block text-sm font-semibold">
        Your review
        <textarea
          className={field}
          rows={4}
          maxLength={1500}
          value={f.body}
          onChange={(e) => setF({ ...f, body: e.target.value })}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!ok || state === "busy"}
        className="mt-4 flex min-h-tap w-full items-center justify-center gap-2 rounded-2xl bg-evergreen px-6 font-semibold text-cream disabled:opacity-50"
      >
        {state === "busy" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
        Send review
      </button>
      <p className="mt-2 text-xs text-ink-soft">
        Reviews are checked before they appear on our site, with your first name only.
      </p>
    </form>
  );
}
