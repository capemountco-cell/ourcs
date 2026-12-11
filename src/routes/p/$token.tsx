import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  Check,
  Gift,
  Loader2,
  Lock,
  Mail,
  Moon,
  Music,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { SaveLink } from "@/components/SaveLink";
import { SampleMovie } from "@/components/site/SampleMovie";
import { adminApi, adminKey, api, ApiFailure } from "@/lib/api";
import type { PreviewView, ReviewView } from "@/lib/api-types";
import { BRAND_NAME } from "@/lib/brand";
import {
  ADDONS,
  BUNDLE_PARTS,
  BUNDLE_SAVING_CENTS,
  deadlineLabel,
  formatPrice,
  LENGTHS,
  normalizeAddons,
  quote,
  type AddonId,
  type Length,
} from "@/lib/pricing";

export const Route = createFileRoute("/p/$token")({
  head: () => ({
    meta: [{ title: `Your preview · ${BRAND_NAME}` }, { name: "robots", content: "noindex" }],
  }),
  component: PreviewPage,
});

// The preview is link-only: the token in the URL is the key. Everything here comes from
// the server; prices are shown with the shared calculation and charged by the server.
function PreviewPage() {
  const { token } = Route.useParams();
  const q = useQuery({
    queryKey: ["preview", token],
    queryFn: () => api.preview(token),
    // Keep polling while the poster or a character is still being drawn.
    refetchInterval: (query) => {
      const d = query.state.data;
      return d && (!d.poster || d.characters.some((c) => !c.image)) ? 4000 : false;
    },
    retry: (n, e) => !(e instanceof ApiFailure && e.status === 404) && n < 3,
  });

  if (q.isPending) {
    return (
      <Centered>
        <Loader2 className="mx-auto size-8 animate-spin text-evergreen" aria-label="Loading" />
      </Centered>
    );
  }
  if (q.isError) {
    return (
      <Centered>
        <Logo className="mx-auto mb-6 w-28 text-evergreen" />
        <h1 className="font-display text-2xl font-semibold">We couldn't open this preview</h1>
        <p className="mt-2 text-ink-soft">
          {q.error instanceof ApiFailure ? q.error.message : "Please check the link and try again."}
        </p>
        <Link to="/create" className="mt-6 inline-block underline underline-offset-4">
          Start a new movie
        </Link>
      </Centered>
    );
  }
  return <Preview p={q.data} token={token} />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-cream px-6 text-center text-ink">
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}

function Preview({ p, token }: { p: PreviewView; token: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(window.location.href), []);
  const deadline = new Date(p.deadline);
  const late = Date.now() > deadline.getTime();
  const ordered = p.order && p.order.status !== "pending_payment" ? p.order : null;
  const toOrder = () => document.getElementById("order")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="min-h-dvh bg-cream text-ink">
      <div className="flex items-center justify-center gap-2 bg-navy px-4 py-2.5 text-center text-sm text-cream">
        <CalendarDays className="size-4 shrink-0 text-gold" aria-hidden />
        {late ? (
          <span>
            Christmas delivery is no longer guaranteed. Your movie still arrives within 24 hours of
            approving the script.
          </span>
        ) : (
          <span>
            Order by <strong>{deadlineLabel(deadline)}</strong>. Ready for Christmas morning.
          </span>
        )}
      </div>

      <main className="mx-auto w-full max-w-md px-5 pb-16">
        <Logo className="mx-auto mt-6 w-20 text-evergreen" />

        <h1 className="mt-4 text-center font-display text-3xl leading-tight font-semibold">
          {p.title}
        </h1>
        {p.tagline ? <p className="mt-1 text-center text-ink-soft italic">{p.tagline}</p> : null}

        <PosterCase src={p.poster} title={p.title} />

        {ordered ? (
          <Link
            to="/o/$token"
            params={{ token: ordered.token }}
            className="mt-8 flex min-h-tap w-full items-center justify-center rounded-2xl bg-evergreen px-6 text-lg font-semibold text-cream"
          >
            See your order
          </Link>
        ) : (
          <button
            type="button"
            onClick={toOrder}
            className="mt-8 flex min-h-tap w-full items-center justify-center rounded-2xl bg-gold px-6 text-lg font-semibold text-navy"
          >
            Make it a movie
          </button>
        )}

        <Section title="Your Christmas movie">
          <ul className="space-y-2.5">
            <Tick>
              <strong>90 seconds to 3 minutes</strong>, narrated, with original music
            </Tick>
            <Tick>
              <strong>Your characters</strong> star in every scene
            </Tick>
            <Tick>
              Ready <strong>within 24 hours</strong> after you approve the script
            </Tick>
            <Tick>
              Not happy with it? <strong>Full refund</strong>
            </Tick>
          </ul>
          <div className="mt-5 flex gap-3 rounded-2xl border-2 border-evergreen/30 bg-paper p-4">
            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-evergreen text-cream">
              <Check className="size-4" aria-hidden />
            </span>
            <p className="text-sm">
              <strong>Your poster and characters are ready.</strong> The movie is made after you
              order, and before we animate anything you read the script and see the first scenes.
            </p>
          </div>
        </Section>

        {p.characters.length ? (
          <Section title="Your cast">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {p.characters.map((c) => (
                <figure key={c.name} className="rounded-2xl bg-white p-2 text-center shadow-sm">
                  {c.image ? (
                    <img
                      src={c.image}
                      alt={c.name}
                      className="aspect-square w-full rounded-xl object-contain"
                    />
                  ) : (
                    <div className="grid aspect-square w-full place-items-center rounded-xl bg-cream-deep">
                      <Loader2 className="size-6 animate-spin text-evergreen" aria-hidden />
                    </div>
                  )}
                  <figcaption className="mt-1 text-sm font-semibold">{c.name}</figcaption>
                </figure>
              ))}
            </div>
          </Section>
        ) : null}

        {p.hero ? (
          <Section title="A first look">
            <img
              src={p.hero}
              alt={`A scene from ${p.title}`}
              className="aspect-[3/2] w-full rounded-2xl object-cover shadow-[0_18px_30px_-12px_rgba(10,20,40,0.45)]"
            />
            <p className="mt-2 text-center text-sm text-ink-soft">
              Your cast in your first scene. The movie animates scenes like this one.
            </p>
          </Section>
        ) : null}

        {p.synopsis ? (
          <Section title="How your story begins">
            {p.synopsis
              .split(/\n{2,}/)
              .filter(Boolean)
              .map((para, i) => (
                <p key={i} className="mt-3 leading-relaxed first:mt-0">
                  {para}
                </p>
              ))}
          </Section>
        ) : null}

        {p.chapters.length ? (
          <Section title="Five chapters, all about you">
            <ol className="space-y-3">
              {p.chapters.map((c, i) => (
                <li key={i} className="flex gap-3 rounded-2xl bg-paper p-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy font-display font-semibold text-gold">
                    {i + 1}
                  </span>
                  <span>
                    <span className="block font-semibold">{c.title}</span>
                    {c.quote ? (
                      <span className="mt-0.5 block text-sm text-ink-soft italic">“{c.quote}”</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        ) : null}

        <Section title="See a finished movie">
          <SampleMovie fallbackPoster="/examples/scene-fireplace.webp" />
        </Section>

        {p.reviews.length ? <Reviews reviews={p.reviews} /> : null}

        {ordered ? null : <OrderBlock p={p} token={token} />}

        <SaveLink url={url} />
        <p className="mt-6 text-center">
          <Link to="/create" className="underline underline-offset-4">
            Back to your answers
          </Link>
        </p>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 font-display text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Tick({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Check className="mt-0.5 size-5 shrink-0 text-evergreen" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

/** The poster in a movie case: a dark spine, a soft sheen and a shadow. */
function PosterCase({ src, title }: { src: string | null; title: string }) {
  return (
    <div className="mx-auto mt-6 w-64 [perspective:900px]">
      <div className="relative rounded-md bg-navy p-1.5 pl-4 shadow-[0_24px_40px_-12px_rgba(10,20,40,0.55)] [transform:rotateY(-8deg)]">
        <span className="absolute inset-y-0 left-0 w-3 rounded-l-md bg-gradient-to-r from-black/50 to-transparent" />
        {src ? (
          <img
            src={src}
            alt={`Movie poster: ${title}`}
            className="aspect-[2/3] w-full rounded-sm object-cover"
          />
        ) : (
          <div className="grid aspect-[2/3] w-full place-items-center rounded-sm bg-navy-soft p-6 text-center text-cream">
            <span>
              <Loader2 className="mx-auto size-7 animate-spin text-gold" aria-hidden />
              <span className="mt-3 block text-sm">Your poster is still being drawn…</span>
            </span>
          </div>
        )}
        <span className="pointer-events-none absolute inset-0 rounded-md bg-gradient-to-tr from-transparent via-white/10 to-transparent" />
      </div>
    </div>
  );
}

/** Real reviews only (approved rows of xmas_reviews); the section is hidden when there are none. */
function Reviews({ reviews }: { reviews: ReviewView[] }) {
  return (
    <Section title="What people wrote after their movie arrived">
      <div className="space-y-3">
        {reviews.map((r, i) => (
          <article key={i} className="rounded-2xl bg-paper p-4">
            <div
              className="flex items-center gap-0.5 text-gold-deep"
              role="img"
              aria-label={`${r.rating} out of 5 stars`}
            >
              {Array.from({ length: 5 }, (_, s) => (
                <Star
                  key={s}
                  className={`size-4 ${s < r.rating ? "fill-current" : "opacity-30"}`}
                  aria-hidden
                />
              ))}
            </div>
            <h3 className="mt-2 font-semibold">{r.title}</h3>
            <p className="mt-1 text-sm leading-relaxed">{r.body}</p>
            {r.image ? <img src={r.image} alt="" className="mt-3 w-full rounded-xl" /> : null}
            <p className="mt-3 text-xs text-ink-soft">
              {r.author} · {r.relation}
              {r.verified ? " · ✓ Verified purchase" : ""}
            </p>
          </article>
        ))}
      </div>
    </Section>
  );
}

// ----------------------------------------------------------------------------- order block

const ADDON_COPY: Record<AddonId, { sub: (p: PreviewView) => string; icon: ReactNode }> = {
  bundle: { sub: () => "Song, picture book and letter", icon: <Gift className="size-5" /> },
  song: {
    sub: (p) =>
      p.branch === "partner"
        ? "All about you two, plus the MP3"
        : `All about ${p.names[0] ?? "them"}, plus the MP3`,
    icon: <Music className="size-5" />,
  },
  picture_book: { sub: () => "12 pages as a PDF", icon: <BookOpen className="size-5" /> },
  letter: {
    sub: () => "Read aloud by the narrator after the last chapter",
    icon: <Mail className="size-5" />,
  },
  bedtime_story: {
    sub: () => "A longer story to fall asleep to, as an MP3",
    icon: <Moon className="size-5" />,
  },
};

function OrderBlock({ p, token }: { p: PreviewView; token: string }) {
  // Testing mode: only for the owner's browser (signed in to /aaravos), never for customers.
  const freeTest = useFreeTest();
  const [length, setLength] = useState<Length>(p.length ?? "90s");
  const [addons, setAddons] = useState<AddonId[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const total = useMemo(
    () => quote({ length, addons, extraKids: p.extraKids, kids: p.kids }),
    [length, addons, p.extraKids, p.kids],
  );
  const ready = !!p.poster && p.characters.every((c) => c.image);

  const offered: AddonId[] = [
    "bundle",
    ...BUNDLE_PARTS,
    ...(p.kids ? ["bedtime_story" as const] : []),
  ];
  const bundled = addons.includes("bundle");
  const isOn = (a: AddonId) => addons.includes(a) || (bundled && BUNDLE_PARTS.includes(a));
  // Ticking the bundle covers its three parts; ticking all three by hand becomes the bundle.
  const toggle = (a: AddonId) => {
    const next = isOn(a) ? addons.filter((x) => x !== a) : [...addons, a];
    setAddons(normalizeAddons(next, p.kids));
  };

  const pay = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { url } = await api.checkout(token, length, addons);
      window.location.assign(url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  };

  return (
    <section
      id="order"
      className="mt-12 scroll-mt-4 rounded-3xl bg-paper p-5 shadow-sm ring-1 ring-line"
    >
      <h2 className="font-display text-2xl font-semibold">Your order</h2>

      <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Movie length">
        {LENGTHS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={length === l.id}
            onClick={() => setLength(l.id)}
            className={`rounded-2xl border-2 px-2 py-3 text-center transition ${length === l.id ? "border-evergreen bg-evergreen text-cream" : "border-line bg-cream hover:border-evergreen"}`}
          >
            <span className="block text-sm font-semibold">{l.label}</span>
            <span className="block text-sm tabular-nums opacity-90">{formatPrice(l.cents)}</span>
          </button>
        ))}
      </div>

      <ul className="mt-5 space-y-2 text-sm">
        <Tick>5 chapters, narrated, with original music</Tick>
        <Tick>HD movie for your TV and phone</Tick>
        <Tick>Movie poster with your names</Tick>
        <Tick>Delivered to your private link. Nothing to ship.</Tick>
        <Tick>Printable stocking card with a QR code</Tick>
      </ul>

      <h3 className="mt-7 font-display text-xl font-semibold">Make the gift complete</h3>
      <div className="mt-3 space-y-2">
        {offered.map((a) => {
          const on = isOn(a);
          const inBundle = bundled && BUNDLE_PARTS.includes(a);
          return (
            <label
              key={a}
              className={`flex items-center gap-3 rounded-2xl border-2 p-3 transition ${on ? "border-evergreen bg-evergreen/5" : "border-line bg-cream"} ${inBundle ? "opacity-70" : "cursor-pointer"}`}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={inBundle}
                onChange={() => toggle(a)}
                className="size-5 shrink-0 accent-[var(--brand-evergreen)]"
              />
              <span
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-navy text-gold"
                aria-hidden
              >
                {ADDON_COPY[a].icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{ADDONS[a].label}</span>
                {a === "bundle" ? (
                  <span className="mt-0.5 inline-block rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-navy">
                    You save {formatPrice(BUNDLE_SAVING_CENTS)}
                  </span>
                ) : null}
                <span className="block text-sm text-ink-soft">{ADDON_COPY[a].sub(p)}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {inBundle ? "Included" : `+ ${formatPrice(ADDONS[a].cents)}`}
              </span>
            </label>
          );
        })}
      </div>

      <dl className="mt-6 space-y-1.5 border-t border-line pt-4 text-sm">
        {total.items.map((i) => (
          <div key={i.id} className="flex justify-between gap-3">
            <dt>
              {i.label}
              {i.qty > 1 ? ` × ${i.qty}` : ""}
            </dt>
            <dd className="tabular-nums">{formatPrice(i.unitCents * i.qty)}</dd>
          </div>
        ))}
        <div className="flex justify-between pt-2 text-lg font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatPrice(total.totalCents)}</dd>
        </div>
      </dl>

      <button
        type="button"
        onClick={() => void pay()}
        disabled={busy || !ready}
        className="mt-5 flex min-h-tap w-full items-center justify-center gap-2 rounded-2xl bg-evergreen px-6 text-lg font-semibold text-cream disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <Lock className="size-5" aria-hidden />
        )}
        {!ready
          ? "Your poster is almost ready…"
          : freeTest
            ? "Make my movie (free test)"
            : `Pay ${formatPrice(total.totalCents)}`}
      </button>
      {freeTest ? (
        <p className="mt-3 rounded-xl bg-gold/20 px-3 py-2 text-center text-sm text-ink">
          Testing mode: {freeTest} free {freeTest === 1 ? "order" : "orders"} left. No payment is
          taken. Customers always pay.
        </p>
      ) : null}
      {err ? (
        <p role="alert" className="mt-3 text-center text-sm text-destructive">
          {err}
        </p>
      ) : null}
      <p className="mt-3 text-center text-xs text-ink-soft">
        Apple Pay, Google Pay, PayPal or card on the next step. Secure payment by Stripe.
      </p>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-ink-soft">
        <ShieldCheck className="size-4 text-evergreen" aria-hidden />
        14-day money-back guarantee
      </p>
    </section>
  );
}

/** Free test orders left, when this browser is signed in to /aaravos; else 0. */
function useFreeTest() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!adminKey.get()) return;
    adminApi
      .settings()
      .then((s) => setLeft(s.freeOrdersLeft))
      .catch(() => setLeft(0));
  }, []);
  return left;
}
