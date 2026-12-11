import { Check, Loader2, PenLine } from "lucide-react";
import { useState } from "react";

import { ApiFailure } from "@/lib/api";
import type { OrderView, ScriptView } from "@/lib/api-types";

const LETTER_MAX = 1500;

/**
 * Stage 5: the buyer reads the script chapter by chapter, may ask for changes (two rounds),
 * writes their letter if they bought one, then approves. Approval starts production.
 */
export function ScriptReview({
  script,
  onRevise,
  onApprove,
}: {
  script: ScriptView;
  onRevise: (requests: Record<string, string>) => Promise<OrderView>;
  onApprove: (letter: string | undefined) => Promise<OrderView>;
}) {
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [letter, setLetter] = useState(script.letter ?? "");
  const [busy, setBusy] = useState<"revise" | "approve" | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const asked = Object.entries(changes).filter(([, v]) => v.trim());

  async function act(kind: "revise" | "approve") {
    setBusy(kind);
    setError("");
    try {
      if (kind === "revise")
        await onRevise(Object.fromEntries(asked.map(([k, v]) => [k, v.trim()])));
      else await onApprove(script.needsLetter ? letter.trim() : undefined);
      setChanges({});
      setConfirming(false);
    } catch (e) {
      setError(e instanceof ApiFailure ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mt-8 text-left">
      <h2 className="text-center font-display text-2xl font-semibold">Your script is ready</h2>
      <p className="mt-2 text-center text-ink-soft">
        Read it through. Every line below is spoken by the narrator over the animation.
        {script.revisionsLeft > 0
          ? ` You can ask for changes ${script.revisionsLeft === 2 ? "twice" : "once more"}.`
          : " You've used your rounds of changes."}
      </p>

      <ol className="mt-6 space-y-5">
        {script.chapters.map((c) => (
          <li key={c.n} className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
            {c.still ? (
              <img
                src={c.still}
                alt={`Chapter ${c.n}: ${c.title}`}
                className="aspect-[3/2] w-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="grid aspect-[3/2] place-items-center bg-cream-deep text-sm text-ink-soft">
                <Loader2 className="size-6 animate-spin" aria-label="Drawing this scene" />
              </div>
            )}
            <div className="p-4">
              <p className="text-xs font-semibold tracking-wide text-gold-deep uppercase">
                Chapter {c.n}
              </p>
              <h3 className="font-display text-xl font-semibold">{c.title}</h3>
              <div className="mt-2 space-y-1.5 font-display text-[1.05rem] leading-relaxed italic">
                {c.narration.map((line, i) => (
                  <p key={i}>“{line}”</p>
                ))}
              </div>
              {script.revisionsLeft > 0 ? (
                open === c.n || changes[c.n] ? (
                  <label className="mt-3 block">
                    <span className="text-sm font-semibold">What should change?</span>
                    <textarea
                      value={changes[c.n] ?? ""}
                      onChange={(e) => setChanges({ ...changes, [c.n]: e.target.value })}
                      maxLength={600}
                      rows={3}
                      autoFocus={open === c.n}
                      placeholder="e.g. Butter steals the dessert, and the smoke alarm goes off"
                      className="mt-1 w-full rounded-xl border-2 border-line bg-cream px-3 py-2 outline-none focus:border-gold-deep"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpen(c.n)}
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-evergreen underline-offset-4 hover:underline"
                  >
                    <PenLine className="size-4" aria-hidden /> Change this chapter
                  </button>
                )
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      {asked.length ? (
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void act("revise")}
          className="mt-6 flex min-h-tap w-full items-center justify-center gap-2 rounded-2xl border-2 border-evergreen px-6 text-lg font-semibold text-evergreen disabled:opacity-60"
        >
          {busy === "revise" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null}
          Rewrite {asked.length === 1 ? "this chapter" : `these ${asked.length} chapters`}
        </button>
      ) : null}

      {script.needsLetter ? (
        <label className="mt-8 block rounded-2xl bg-paper p-4 ring-1 ring-line">
          <span className="font-display text-xl font-semibold">Your letter</span>
          <span className="mt-1 block text-sm text-ink-soft">
            Shown on screen and read aloud by the narrator after the last chapter. Write it the way
            you'd say it.
          </span>
          <textarea
            value={letter}
            onChange={(e) => setLetter(e.target.value)}
            maxLength={LETTER_MAX}
            rows={7}
            placeholder={"Dear …,\n\n"}
            className="mt-3 w-full rounded-xl border-2 border-line bg-cream px-3 py-2 font-display text-lg outline-none focus:border-gold-deep"
          />
          <span className="block text-right text-xs text-ink-soft tabular-nums">
            {letter.length}/{LETTER_MAX}
          </span>
        </label>
      ) : null}

      {confirming ? (
        <div className="mt-6 rounded-2xl bg-navy p-4 text-cream">
          <p className="font-semibold">Approve and start animating?</p>
          <p className="mt-1 text-sm text-cream/80">
            After this the script{script.needsLetter ? " and letter" : ""} can't be changed. Your
            movie arrives on this page within 24 hours.
          </p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-tap flex-1 rounded-2xl border border-cream/40 font-semibold"
            >
              Not yet
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void act("approve")}
              className="flex min-h-tap flex-1 items-center justify-center gap-2 rounded-2xl bg-gold font-semibold text-navy disabled:opacity-60"
            >
              {busy === "approve" ? (
                <Loader2 className="size-5 animate-spin" aria-hidden />
              ) : (
                <Check className="size-5" aria-hidden />
              )}
              Approve
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={!!busy || asked.length > 0 || (script.needsLetter && !letter.trim())}
          onClick={() => setConfirming(true)}
          className="mt-6 flex min-h-tap w-full items-center justify-center gap-2 rounded-2xl bg-evergreen px-6 text-lg font-semibold text-cream disabled:opacity-50"
        >
          <Check className="size-5" aria-hidden /> Approve the script
        </button>
      )}
      {asked.length > 0 ? (
        <p className="mt-2 text-center text-sm text-ink-soft">
          Send your changes first, or clear them to approve as it is.
        </p>
      ) : script.needsLetter && !letter.trim() ? (
        <p className="mt-2 text-center text-sm text-ink-soft">Write your letter to approve.</p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-center text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
