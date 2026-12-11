import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api, ApiFailure, uploadPhoto } from "@/lib/api";
import type { CharacterView, DraftState, GenerationStatus } from "@/lib/api-types";
import { branchOf } from "@/lib/funnel/answers";
import { TURNSTILE_SITE_KEY } from "@/lib/config";
import { formatPrice, LENGTHS } from "@/lib/pricing";

import { MockCharacter, MockPoster } from "./art";
import { Heading, PrimaryButton, TextLink } from "./FunnelShell";
import { Turnstile } from "./Turnstile";
import { DRAFT_KEY, whenSaved } from "./useDraft";

type TailProps = {
  state: DraftState;
  prefix: string;
  go: (nodeId: string) => void;
  goPreview: (token: string) => void;
};

const GEN_KEY = ["generation"] as const;

/** Polls generation state; `start` kicks off (idempotently) the step this screen needs. */
function useGeneration(
  start: () => Promise<GenerationStatus>,
  done: (s: GenerationStatus) => boolean,
) {
  const qc = useQueryClient();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    whenSaved()
      .then(start)
      .then((s) => qc.setQueryData(GEN_KEY, s))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not start"));
  }, [qc, start]);
  const q = useQuery({
    queryKey: GEN_KEY,
    queryFn: () => api.status(),
    refetchInterval: (query) => (query.state.data && done(query.state.data) ? false : 1000),
  });
  return { status: q.data, error };
}

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-base font-semibold">
        <span>{label}</span>
        <span className="tabular-nums text-gold-deep">{value}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-evergreen transition-[width] duration-700 ease-out"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

const joinNames = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const settled = (st: string) => st === "succeeded" || st === "failed" || st === "cancelled";

/** Story and every character finished, one way or the other. */
const allDrawn = (s: GenerationStatus) =>
  settled(s.story.status) &&
  s.characters.length > 0 &&
  s.characters.every((c) => settled(c.status));

/**
 * Signed URLs change on every poll; keep the first one per image so the <img> doesn't
 * reload each second. A new drawing has a new imageId.
 */
const urlCache = new Map<string, string>();
function stableUrl(imageId: string | null, url: string | null): string | null {
  if (!imageId || !url) return url;
  if (!urlCache.has(imageId)) urlCache.set(imageId, url);
  return urlCache.get(imageId) ?? url;
}

// ---------------------------------------------------------------------------- characters

/** Marks a tail node done and keeps the cached draft in step, so the next route is reachable. */
function useMarkDone() {
  const qc = useQueryClient();
  return async (node: string) => {
    const s = await api.answer(node, { kind: "done" });
    qc.setQueryData(DRAFT_KEY, s);
  };
}

export function CharactersScreen(props: TailProps) {
  // Turnstile (when configured) runs before generation starts.
  const [token, setToken] = useState<string | null>(TURNSTILE_SITE_KEY ? null : "");
  if (token === null)
    return (
      <div>
        <Heading title="We're drawing your characters" />
        <Turnstile onToken={setToken} />
      </div>
    );
  return <Characters {...props} token={token} />;
}

function Characters({ state, prefix, go, token }: TailProps & { token: string }) {
  const start = useCallback(() => api.startGeneration(token || undefined), [token]);
  const { status, error } = useGeneration(start, allDrawn);
  const markDone = useMarkDone();
  const [redrawing, setRedrawing] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [mountedAt] = useState(() => Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const continueWithoutWaiting = async () => {
    setLeaving(true);
    try {
      await markDone(`${prefix}gen_characters`);
      await api.startPoster();
      await markDone(`${prefix}gen_poster`);
      go(`${prefix}email`);
    } catch {
      setLeaving(false);
    }
  };

  const finish = async () => {
    setLeaving(true);
    try {
      await markDone(`${prefix}gen_characters`);
      go(`${prefix}gen_poster`);
    } catch {
      setLeaving(false);
    }
  };

  if (error)
    return (
      <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
        {error}
      </p>
    );

  if (status && allDrawn(status)) {
    const names = status.characters.map((c) => c.name);
    const isPartner = branchOf(state.answers) === "partner";
    return (
      <div>
        <Heading
          title={`Meet ${joinNames(names)}`}
          sub={
            isPartner
              ? "This is how you two look in the movie"
              : "This is how everyone looks in the movie"
          }
        />
        <CharacterGrid
          characters={status.characters}
          adjusting={adjusting}
          onAdjust={setAdjusting}
        />
        {adjusting ? (
          <AdjustPanel
            character={status.characters.find((c) => c.personKey === adjusting)!}
            onClose={(redrawn) => {
              setAdjusting(null);
              if (redrawn) setRedrawing(redrawn);
            }}
          />
        ) : null}
        <div className="mt-6">
          <PrimaryButton loading={leaving} onClick={() => void finish()}>
            Continue
          </PrimaryButton>
        </div>
      </div>
    );
  }

  const firstDone =
    !!status &&
    settled(status.story.status) &&
    status.characters.some((c) => c.status === "succeeded");
  const showSkip = firstDone || now - mountedAt > 20000;

  return (
    <div>
      <Heading title={redrawing ? `Redrawing ${redrawing}` : "We're drawing your characters"} />
      <WaitingScene />
      <div className="mt-6 space-y-4" aria-live="polite">
        <Bar label="Reading your story" value={status?.story.progress ?? 0} />
        {(status?.characters ?? []).map((c) => (
          <Bar key={c.personKey} label={`Drawing ${c.name}`} value={c.progress} />
        ))}
      </div>
      {status && status.characters.length > 0 && !redrawing && showSkip ? (
        <div className="mt-6">
          <TextLink onClick={() => void continueWithoutWaiting()}>
            {leaving ? "One moment…" : "Continue without waiting"}
          </TextLink>
        </div>
      ) : null}
    </div>
  );
}

function WaitingScene() {
  // Stand-in for the waiting illustration (generated with the option art).
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-[linear-gradient(160deg,var(--brand-navy-soft),var(--brand-navy))]">
      <div
        aria-hidden
        className="absolute inset-0 opacity-60 [background-image:radial-gradient(white_1px,transparent_1.6px)] [background-size:26px_26px] motion-safe:animate-[pulse_4s_ease-in-out_infinite]"
      />
      <div
        aria-hidden
        className="absolute inset-x-[18%] top-[22%] bottom-[30%] rounded-t-[40%] border-4 border-cream/30"
      />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[30%] bg-evergreen-deep" />
      <div
        aria-hidden
        className="absolute bottom-[26%] left-1/2 size-10 -translate-x-1/2 rounded-full bg-gold/90 blur-md"
      />
    </div>
  );
}

function CharacterGrid({
  characters,
  adjusting,
  onAdjust,
}: {
  characters: CharacterView[];
  adjusting: string | null;
  onAdjust: (p: string) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-5">
      {characters.map((c) => (
        <div key={c.personKey} className="text-center">
          {c.image?.startsWith("mock:") ? (
            <MockCharacter kind={c.kind} name={c.name} />
          ) : c.image ? (
            <img
              src={stableUrl(c.imageId, c.image) ?? undefined}
              alt={`${c.name} as a movie character`}
              className="aspect-[2/3] w-full rounded-2xl bg-white object-contain"
            />
          ) : (
            <div className="grid aspect-[2/3] w-full place-items-center rounded-2xl border-2 border-dashed border-line bg-paper px-2 text-sm text-ink-soft">
              {c.status === "failed" ? "We couldn't draw this one" : "Drawing…"}
            </div>
          )}
          <p className="mt-2 font-semibold">{c.name}</p>
          {c.notice ? <p className="mt-1 text-xs text-ink-soft">{c.notice}</p> : null}
          {c.status === "failed" ? (
            <RetryButton person={c.personKey} />
          ) : (
            <button
              type="button"
              disabled={!c.canRedraw}
              onClick={() => onAdjust(c.personKey)}
              aria-expanded={adjusting === c.personKey}
              className="mt-1.5 rounded-full border-2 border-evergreen px-4 py-1.5 text-sm font-semibold text-evergreen disabled:border-line disabled:text-ink-soft"
            >
              {c.canRedraw ? "Adjust" : "Redrawn"}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function RetryButton({ person }: { person?: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        api
          .retry(person ? "characters" : "poster", person)
          .then((s) => qc.setQueryData(GEN_KEY, s))
          .finally(() => setBusy(false));
      }}
      className="mt-1.5 rounded-full border-2 border-evergreen px-4 py-1.5 text-sm font-semibold text-evergreen disabled:opacity-50"
    >
      Try again
    </button>
  );
}

function AdjustPanel({
  character,
  onClose,
}: {
  character: CharacterView;
  onClose: (redrawn?: string) => void;
}) {
  const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const redraw = async () => {
    setBusy(true);
    setErr(null);
    try {
      const paths = await Promise.all(
        files.map((f) => uploadPhoto(f, character.personKey, "adjust")),
      );
      const s = await api.adjust(character.personKey, paths);
      qc.setQueryData(GEN_KEY, s);
      void qc.invalidateQueries({ queryKey: GEN_KEY });
      onClose(character.name);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Redraw failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="mt-6 rounded-3xl border-2 border-evergreen bg-paper p-5"
      aria-label={`Adjust ${character.name}`}
    >
      <h2 className="font-display text-xl font-semibold text-evergreen">
        Draw {character.name} more accurately
      </h2>
      <p className="mt-2 text-base">
        <strong>Add up to three more photos of {character.name}.</strong> Front-facing photos with a
        clear view of the face work best. Each character can be redrawn once, and these photos are
        deleted as soon as the redraw is done.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {previews.map((u, i) => (
          <div key={u} className="relative size-24 overflow-hidden rounded-xl">
            <img src={u} alt="" className="size-full object-cover" />
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}
              className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-navy/70 text-cream"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
        {files.length < 3 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="grid size-24 place-items-center rounded-xl border-2 border-dashed border-evergreen text-sm font-semibold text-evergreen"
          >
            <span className="flex flex-col items-center gap-1">
              <Plus className="size-5" />
              Add photos
            </span>
          </button>
        ) : null}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => setFiles((f) => [...f, ...Array.from(e.target.files ?? [])].slice(0, 3))}
        />
      </div>
      {err ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {err}
        </p>
      ) : null}
      <button
        type="button"
        disabled={!files.length || busy}
        onClick={() => void redraw()}
        className="mt-5 flex min-h-tap w-full items-center justify-center gap-2 rounded-2xl bg-navy text-lg font-semibold text-cream disabled:opacity-45"
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : null}
        Redraw {character.name}
      </button>
      <div className="mt-2">
        <TextLink onClick={() => onClose()}>Cancel</TextLink>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------- poster

export function PosterScreen({ prefix, go }: TailProps) {
  const { status, error } = useGeneration(api.startPoster, (s) => settled(s.poster?.status ?? ""));
  const markDone = useMarkDone();
  const [leaving, setLeaving] = useState(false);
  const p = status?.poster;
  const progress = p?.progress ?? 0;
  const third = (i: number) => Math.max(0, Math.min(100, Math.round((progress - i * 33.34) * 3)));
  const done = p?.status === "succeeded";

  return (
    <div>
      <Heading title="Your movie poster" />
      {error ? (
        <p role="alert" className="mb-4 rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {error}
        </p>
      ) : null}
      <div className="relative mx-auto w-[82%] overflow-hidden rounded-2xl">
        {p?.image && !p.image.startsWith("mock:") ? (
          <img
            src={stableUrl(p.imageId, p.image) ?? undefined}
            alt={`Movie poster: ${p.title}`}
            className="aspect-[2/3] w-full object-cover"
          />
        ) : p ? (
          <MockPoster title={p.title} tagline={p.tagline} />
        ) : (
          <div className="aspect-[2/3] bg-navy" />
        )}
        <div
          aria-hidden
          className={`absolute inset-y-0 left-0 w-1/2 bg-[repeating-linear-gradient(90deg,var(--brand-evergreen-deep)_0_10px,var(--brand-evergreen)_10px_22px)] shadow-[inset_-12px_0_20px_rgb(0_0_0/0.35)] ${done ? "curtain-open-left" : ""}`}
        />
        <div
          aria-hidden
          className={`absolute inset-y-0 right-0 w-1/2 bg-[repeating-linear-gradient(90deg,var(--brand-evergreen)_0_12px,var(--brand-evergreen-deep)_12px_22px)] shadow-[inset_12px_0_20px_rgb(0_0_0/0.35)] ${done ? "curtain-open-right" : ""}`}
        />
        <div aria-hidden className="absolute inset-x-0 top-0 h-5 bg-gold-deep/90" />
      </div>
      {p?.status === "failed" ? (
        <div className="mt-6 text-center">
          <p>The poster didn't come out right.</p>
          <RetryButton />
        </div>
      ) : done ? (
        <div className="mt-6">
          <PrimaryButton
            loading={leaving}
            onClick={() => {
              setLeaving(true);
              markDone(`${prefix}gen_poster`).then(
                () => go(`${prefix}email`),
                () => setLeaving(false),
              );
            }}
          >
            Continue
          </PrimaryButton>
        </div>
      ) : (
        <div className="mt-6 space-y-4" aria-live="polite">
          <Bar label="Your characters take the stage" value={third(0)} />
          <Bar label="Painting the poster" value={third(1)} />
          <Bar label="Adding the title" value={third(2)} />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- email

export function EmailScreen({ state, prefix, go }: TailProps) {
  const qc = useQueryClient();
  const poster = qc.getQueryData<GenerationStatus>(GEN_KEY)?.poster;
  const [email, setEmail] = useState(
    typeof state.answers["email"] === "string" ? (state.answers["email"] as string) : "",
  );
  const [warn, setWarn] = useState<"disposable" | "invalid" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async (override: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.email(email, override);
      if (!r.ok) {
        setWarn(r.reason);
        return;
      }
      qc.setQueryData(DRAFT_KEY, r.state);
      go(`${prefix}length`);
    } catch (e) {
      setErr(e instanceof ApiFailure ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send(false);
      }}
    >
      <div className="mb-6 flex items-start gap-4">
        <h1 className="flex-1 font-display text-[1.9rem] leading-[1.12] font-semibold tracking-tight">
          Your story is ready to roll.
        </h1>
        {poster ? (
          <div className="w-20 shrink-0 rotate-2">
            {poster.image && !poster.image.startsWith("mock:") ? (
              <img
                src={stableUrl(poster.imageId, poster.image) ?? undefined}
                alt=""
                className="aspect-[2/3] w-full rounded-lg object-cover shadow-xl"
              />
            ) : (
              <MockPoster title={poster.title} tagline={poster.tagline} small />
            )}
          </div>
        ) : null}
      </div>
      <label htmlFor="email" className="mb-2 block text-lg font-semibold">
        Where should we send your preview?
      </label>
      <div className="relative">
        <Mail
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-soft"
          aria-hidden
        />
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setWarn(null);
          }}
          className="w-full rounded-2xl border-2 border-ink/80 bg-paper py-3.5 pr-4 pl-12 text-lg outline-none focus:border-evergreen"
        />
      </div>
      {warn === "disposable" ? (
        <div role="alert" className="mt-3 rounded-2xl border-2 border-gold-deep bg-paper px-4 py-3">
          <p>
            That looks like a throwaway address. Those inboxes vanish after a while, and your
            preview and movie would vanish with them.
          </p>
          <button
            type="button"
            onClick={() => void send(true)}
            className="mt-2 font-semibold underline underline-offset-4"
          >
            This address is right, continue
          </button>
        </div>
      ) : null}
      {warn === "invalid" ? (
        <p role="alert" className="mt-3 text-destructive">
          Please check the email address.
        </p>
      ) : null}
      <p className="mt-4 rounded-2xl bg-cream-deep px-4 py-3 text-base text-ink-soft">
        We'll send your preview here. If you haven't ordered, we'll remind you no more than three
        times, plus once before the Christmas order deadline. Details in our{" "}
        <a href="/privacy" className="underline underline-offset-4">
          Privacy Policy
        </a>
        .
      </p>
      {err ? (
        <p role="alert" className="mt-3 text-destructive">
          {err}
        </p>
      ) : null}
      <div className="mt-5">
        <PrimaryButton type="submit" disabled={!email.trim()} loading={busy}>
          {busy ? "Getting your preview ready…" : "Send me my preview"}
        </PrimaryButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------- length

export function LengthScreen({ state, goPreview }: TailProps) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const prev = state.answers["length"];

  const pick = async (id: string) => {
    if (picked) return;
    setPicked(id);
    setErr(null);
    try {
      const s = await api.length(id);
      qc.setQueryData(DRAFT_KEY, s);
      goPreview(s.previewToken);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setPicked(null);
    }
  };

  return (
    <div>
      <Heading title="How long should your movie be?" />
      <div className="space-y-3">
        {LENGTHS.map((l) => {
          const on = picked ? picked === l.id : prev === l.id;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => void pick(l.id)}
              aria-pressed={on}
              className={`w-full rounded-2xl border-2 bg-paper p-4 text-left transition ${on ? "border-evergreen shadow-[0_3px_0_var(--brand-evergreen)]" : "border-ink/80 hover:border-evergreen"} ${picked === l.id ? "answer-picked" : ""}`}
            >
              <span className="flex items-baseline justify-between text-lg font-semibold">
                {l.label}
                <span className="tabular-nums">{formatPrice(l.cents)}</span>
              </span>
              <FilmStrip frames={l.frames} />
            </button>
          );
        })}
      </div>
      {err ? (
        <p role="alert" className="mt-4 text-destructive">
          {err}
        </p>
      ) : null}
    </div>
  );
}

function FilmStrip({ frames }: { frames: number }) {
  return (
    <span className="mt-3 inline-flex gap-1 rounded-md bg-navy p-1.5" aria-hidden>
      {Array.from({ length: frames }, (_, i) => (
        <span
          key={i}
          className="block h-9 w-14 rounded-sm"
          style={{
            background: `linear-gradient(${120 + i * 40}deg, var(--brand-evergreen), var(--brand-navy-soft) 60%, var(--brand-gold-deep))`,
          }}
        />
      ))}
    </span>
  );
}
