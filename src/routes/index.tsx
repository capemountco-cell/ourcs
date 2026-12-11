import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, Lock, Menu, ShieldCheck, Star, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { Footer } from "@/components/site/Footer";
import { SampleMovie } from "@/components/site/SampleMovie";
import { api } from "@/lib/api";
import type { ReviewView } from "@/lib/api-types";
import { BRAND_NAME } from "@/lib/brand";
import {
  ADDONS,
  BUNDLE_SAVING_CENTS,
  deadlineLabel,
  formatPrice,
  LENGTHS,
  orderDeadline,
} from "@/lib/pricing";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${BRAND_NAME} · A Christmas movie starring the people you love` },
      {
        name: "description",
        content:
          "An animated Christmas movie starring the people you love, made from your story and a photo or two. Free preview, you approve the script, ready within 24 hours.",
      },
    ],
  }),
  component: Landing,
});

const DEADLINE = orderDeadline(import.meta.env["VITE_ORDER_DEADLINE"] as string | undefined);

function Cta({
  className = "",
  tone = "gold",
  children = "Start my free preview",
}: {
  className?: string;
  tone?: "gold" | "green";
  children?: ReactNode;
}) {
  const colors =
    tone === "gold"
      ? "bg-gold text-evergreen-deep hover:brightness-105"
      : "bg-evergreen text-cream hover:bg-evergreen-deep";
  return (
    <Link
      to="/create"
      className={`inline-flex min-h-tap items-center justify-center gap-2 rounded-full px-8 text-lg font-semibold shadow-[0_14px_30px_-14px_rgba(0,0,0,0.5)] transition ${colors} ${className}`}
    >
      {children} <ArrowRight className="size-5" aria-hidden />
    </Link>
  );
}

function Landing() {
  return (
    <div className="bg-cream pb-24 text-ink sm:pb-0">
      <Header />
      <Hero />
      <Posters />
      <HowItWorks />
      <BeforeAfter />
      <Why />
      <Reviews />
      <Pricing />
      <Guarantee />
      <Footer />
      <MobileBar />
    </div>
  );
}

/** Small caps kicker above a section title. */
function Kicker({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return (
    <p
      className={`text-xs font-semibold tracking-[0.22em] uppercase sm:text-sm ${light ? "text-gold" : "text-gold-deep"}`}
    >
      {children}
    </p>
  );
}

/** A thin gold rule with a star in the middle. */
function Ornament({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-3 text-gold ${className}`} aria-hidden>
      <span className="h-px w-16 bg-gold sm:w-24" />
      <Star className="size-4 fill-current" />
      <span className="h-px w-16 bg-gold sm:w-24" />
    </div>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const links = [
    ["#sample", "Sample movie"],
    ["#how", "How it works"],
    ["#pricing", "Pricing"],
  ] as const;
  return (
    <header className="sticky top-0 z-40 border-b border-gold/30 bg-evergreen-deep text-cream">
      <div className="mx-auto grid h-18 max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 sm:h-22 sm:px-6">
        <div className="flex items-center">
          <nav className="hidden gap-7 text-sm font-semibold md:flex" aria-label="Main">
            {links.map(([h, l]) => (
              <a key={h} href={h} className="text-cream/85 hover:text-cream">
                {l}
              </a>
            ))}
          </nav>
          <button
            className="grid size-12 place-items-center md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <Link to="/" aria-label={BRAND_NAME} className="justify-self-center">
          <Logo className="w-14 text-gold sm:w-20" />
        </Link>
        <div className="flex justify-end">
          <Link
            to="/create"
            className="hidden min-h-11 items-center rounded-full bg-gold px-5 text-sm font-semibold text-evergreen-deep hover:brightness-105 md:inline-flex"
          >
            Start free preview
          </Link>
        </div>
      </div>
      {open ? (
        <nav className="flex flex-col gap-1 px-5 pb-5 md:hidden" aria-label="Main">
          {links.map(([h, l]) => (
            <a
              key={h}
              href={h}
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-3 text-lg font-semibold"
            >
              {l}
            </a>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

/** Above the fold: the promise, then the movie itself, then the call to action. */
function Hero() {
  return (
    <section
      id="sample"
      className="scroll-mt-20 bg-evergreen px-4 pt-7 pb-12 text-center text-cream sm:px-5 sm:pt-12 sm:pb-16"
    >
      <div className="mx-auto max-w-5xl">
        <Kicker light>The gift they'll watch every year</Kicker>
        <h1 className="mt-3 font-display text-[clamp(1.2rem,6.6vw,4.5rem)] leading-[1.04] font-semibold whitespace-nowrap">
          Starring the people you love
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-base text-cream/90 sm:mt-4 sm:text-xl">
          An animated Christmas movie made from{" "}
          <span className="font-semibold text-gold">
            your names, your memories and your inside jokes.
          </span>
        </p>
        <div className="mx-auto mt-5 max-w-3xl rounded-2xl ring-1 ring-gold/40 md:max-w-[min(48rem,calc((100svh_-_30rem)*1.778))] shadow-[0_30px_70px_-25px_rgba(0,0,0,0.7)] sm:mt-8">
          <SampleMovie
            still="/examples/scene-fireplace.webp"
            fallbackPoster="/examples/scene-fireplace.webp"
          />
        </div>
        <p className="mt-3 font-display text-sm text-cream/75 italic sm:text-base">
          Press play: Matt &amp; Jess, ten Christmases in.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3 sm:mt-8 sm:gap-4">
          <Cta className="w-full max-w-xs sm:w-auto sm:max-w-none" />
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1.5 text-sm text-cream/85 sm:text-base">
            {[
              "Free preview, no card needed",
              "You approve the script",
              "Ready within 24 hours",
            ].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="size-4 text-gold" aria-hidden /> {t}
              </li>
            ))}
          </ul>
          <p className="text-sm text-cream/70">
            Order by <strong className="text-cream">{deadlineLabel(DEADLINE)}</strong> for delivery
            before Christmas.
          </p>
        </div>
      </div>
    </section>
  );
}

const POSTERS = [
  {
    src: "/examples/poster-child.webp",
    alt: "Movie poster: Mia's Christmas, Dragons, Fire Trucks, Christmas!",
    caption: "For the little ones",
    side: "-rotate-3",
  },
  {
    src: "/examples/poster-couple.webp",
    alt: "Movie poster: Matt & Jess, Love Glides Home for Christmas",
    caption: "For the two of you",
    side: "",
  },
  {
    src: "/examples/scene-fireplace.webp",
    alt: "A scene by the fireplace",
    caption: "For the whole family",
    side: "rotate-3",
  },
];

/** Right below the fold: the free poster, which is where every order starts. */
function Posters() {
  return (
    <section className="bg-evergreen-deep px-5 py-14 text-center text-cream sm:py-20">
      <div className="mx-auto max-w-3xl">
        <Kicker light>Free before you pay</Kicker>
        <h2 className="mt-2 font-display text-3xl leading-tight font-semibold sm:text-5xl">
          Your movie poster, in minutes
        </h2>
        <Ornament className="mt-5" />
        <p className="mx-auto mt-5 max-w-xl text-cream/85 sm:text-lg">
          Tell us your story and add a photo or two. Your animated characters and your own movie
          poster appear right away, drawn from your answers. Love it? Then we make the movie.
        </p>
      </div>
      <div className="mx-auto mt-10 flex max-w-5xl items-center justify-center gap-4 sm:mt-14 lg:gap-10">
        {POSTERS.map((p) => (
          <figure
            key={p.src}
            className={`rounded-md bg-cream p-3 pb-3.5 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ${
              p.side
                ? `hidden w-[27%] md:block ${p.side}`
                : "relative z-10 w-[72%] max-w-[340px] md:w-[38%]"
            }`}
          >
            <img
              src={p.src}
              alt={p.alt}
              className="aspect-[2/3] w-full rounded-sm object-cover"
              loading="lazy"
            />
            <figcaption className="mt-2 font-display text-sm text-ink-soft italic">
              {p.caption}
            </figcaption>
          </figure>
        ))}
      </div>
      <Cta className="mt-10 w-full max-w-xs sm:mt-14 sm:w-auto sm:max-w-none">
        See my poster free
      </Cta>
    </section>
  );
}

function Section({
  id,
  title,
  kicker,
  children,
  tone = "cream",
}: {
  id?: string;
  title: string;
  kicker?: string;
  children: ReactNode;
  tone?: "cream" | "deep" | "green";
}) {
  const bg = { cream: "", deep: "bg-cream-deep", green: "bg-evergreen text-cream" }[tone];
  return (
    <section id={id} className={`scroll-mt-20 px-5 py-14 sm:py-24 ${bg}`}>
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          {kicker ? <Kicker light={tone === "green"}>{kicker}</Kicker> : null}
          <h2
            className={`mt-2 font-display text-3xl leading-tight font-semibold sm:text-5xl ${tone === "green" ? "" : "text-evergreen"}`}
          >
            {title}
          </h2>
        </div>
        <div className="mt-8 sm:mt-12">{children}</div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Tell your story",
    text: "A few minutes of easy questions about the people in your movie and the moments you share.",
  },
  {
    title: "Photos become characters",
    text: "Add a photo of each person, or describe them, and we draw them as animated characters.",
  },
  {
    title: "See it free",
    text: "Your characters, movie poster and story outline appear right away. No card needed.",
  },
  {
    title: "Approve, and it's yours",
    text: "Read the script and ask for changes. Your movie is ready within 24 hours, with a link to share.",
  },
];

function HowItWorks() {
  return (
    <Section id="how" kicker="How it works" title="From your story to your movie" tone="deep">
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="flex gap-4 rounded-2xl bg-cream p-5 ring-1 ring-line sm:flex-col sm:gap-3 sm:p-6"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-evergreen font-display text-xl font-semibold text-gold">
              {i + 1}
            </span>
            <div>
              <h3 className="font-display text-xl font-semibold text-evergreen">{s.title}</h3>
              <p className="mt-1 text-ink-soft">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-10 text-center">
        <Cta tone="green" className="w-full max-w-xs sm:w-auto sm:max-w-none" />
      </div>
    </Section>
  );
}

const PAIRS = [
  { name: "Matt", photo: "matt-photo", art: "matt-character" },
  { name: "Jess", photo: "jess-photo", art: "jess-character" },
  { name: "Mia", photo: "mia-photo", art: "mia-character" },
  { name: "Sam", photo: "sam-photo", art: "sam-character" },
];

function BeforeAfter() {
  return (
    <Section kicker="Your photos, animated" title="From one photo to a movie star">
      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
        {PAIRS.map((p) => (
          <figure
            key={p.name}
            className="relative overflow-hidden rounded-2xl bg-white ring-1 ring-line"
          >
            <img
              src={`/examples/${p.art}.webp`}
              alt={`${p.name} as an animated character`}
              className="aspect-[2/3] w-full object-contain"
              loading="lazy"
            />
            <img
              src={`/examples/${p.photo}.webp`}
              alt={`Photo of ${p.name}`}
              className="absolute top-2.5 left-2.5 size-12 rounded-xl object-cover shadow-lg ring-[3px] ring-white sm:size-18"
              loading="lazy"
            />
            <figcaption className="border-t border-line/60 px-4 py-2.5 font-display text-lg font-semibold text-evergreen">
              {p.name}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-5 text-center text-ink-soft">
        One photo each is all it takes. Every character is drawn for your movie alone.
      </p>
    </Section>
  );
}

const WHY = [
  {
    title: "About you, not a template",
    text: "Your names, how you met, your traditions, the jokes only your family gets.",
  },
  {
    title: "See it before you pay",
    text: "Your characters and movie poster are free to preview. No card needed.",
  },
  {
    title: "You approve the script",
    text: "Read it first and ask for changes before anything is animated.",
  },
  {
    title: "A keepsake to share",
    text: "Your names in the credits, downloads to keep and a private link for family.",
  },
];

function Why() {
  return (
    <Section kicker="Why it's different" title="The most personal gift you can give" tone="green">
      <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
        {WHY.map((w) => (
          <div key={w.title} className="border-t border-gold/50 pt-5 text-center">
            <h3 className="font-display text-xl font-semibold text-gold">{w.title}</h3>
            <p className="mt-2 text-cream/85">{w.text}</p>
          </div>
        ))}
      </div>
      <div className="mx-auto mt-12 max-w-xl rounded-md border border-gold/50 bg-evergreen-deep px-5 py-8 text-center outline outline-1 -outline-offset-[10px] outline-gold/25 sm:mt-16 sm:py-10">
        <p className="font-display text-gold italic">Starring</p>
        <p className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Matt · Jess · Butter</p>
        <p className="mt-5 font-display text-gold italic">With love from</p>
        <p className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Matt</p>
        <p className="mt-5 font-display text-lg text-cream/85 italic">
          “Ten Christmases together, and every one has been better than the last…”
        </p>
      </div>
      <p className="mx-auto mt-5 max-w-xl text-center text-cream/85">
        Every movie ends with your names and a dedication from you. Add a letter and the narrator
        reads it aloud.
      </p>
    </Section>
  );
}

/** Real, moderated reviews only. Hidden entirely until there are some. */
function Reviews() {
  const q = useQuery({ queryKey: ["reviews"], queryFn: api.reviews, staleTime: 600_000 });
  if (!q.data?.length) return null;
  return (
    <Section kicker="Reviews" title="What families say">
      <ul className="grid gap-5 md:grid-cols-3">
        {q.data.slice(0, 6).map((r, i) => (
          <ReviewCard key={i} r={r} />
        ))}
      </ul>
    </Section>
  );
}

function ReviewCard({ r }: { r: ReviewView }) {
  return (
    <li className="rounded-2xl bg-white p-5 ring-1 ring-line">
      <div className="flex gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
        {Array.from({ length: 5 }, (_, i) => (
          <Star
            key={i}
            className={`size-4 ${i < r.rating ? "fill-gold text-gold-deep" : "text-line"}`}
            aria-hidden
          />
        ))}
      </div>
      {r.title ? <p className="mt-3 font-semibold">{r.title}</p> : null}
      <p className="mt-2 text-ink-soft">{r.body}</p>
      <p className="mt-3 text-sm font-semibold">
        {r.author}
        {r.relation ? <span className="font-normal text-ink-soft"> · {r.relation}</span> : null}
        {r.verified ? <span className="ml-2 text-xs text-evergreen">Verified order</span> : null}
      </p>
    </li>
  );
}

const ADDON_LIST = [
  { id: "song" as const, text: "An original song about your family, under the credits." },
  { id: "picture_book" as const, text: "A printable book of your movie's scenes and story." },
  { id: "letter" as const, text: "Your own words at the end, on screen and read aloud." },
  { id: "bedtime_story" as const, text: "For kids' movies: a bedtime story starring your child." },
];

function Pricing() {
  return (
    <Section id="pricing" kicker="Pricing" title="One movie, three lengths">
      <p className="-mt-4 text-center text-ink-soft sm:-mt-6">
        One payment, no subscription. Preview free first.
      </p>
      <div className="mx-auto mt-10 grid max-w-5xl items-center gap-5 md:grid-cols-3">
        {LENGTHS.map((l, i) => {
          const rec = i === 1;
          return (
            <div
              key={l.id}
              className={`relative rounded-2xl px-5 text-center ${
                rec
                  ? "order-first bg-evergreen py-10 text-cream shadow-[0_30px_50px_-25px_rgba(0,0,0,0.6)] md:order-none md:py-12"
                  : "bg-white py-8 ring-1 ring-line"
              }`}
            >
              {rec ? (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold px-3.5 py-1 text-xs font-semibold whitespace-nowrap text-evergreen-deep">
                  Recommended
                </span>
              ) : null}
              <p className={`font-display text-xl ${rec ? "text-gold" : "text-evergreen"}`}>
                {l.label}
              </p>
              <p
                className={`mt-2 font-display font-semibold tabular-nums ${rec ? "text-5xl" : "text-4xl text-evergreen"}`}
              >
                {formatPrice(l.cents)}
              </p>
              <p className={`mt-2 text-sm ${rec ? "text-cream/80" : "text-ink-soft"}`}>
                {l.shots} animated scenes, narrated, with music
              </p>
            </div>
          );
        })}
      </div>
      <h3 className="mt-14 text-center font-display text-2xl font-semibold text-evergreen sm:mt-16 sm:text-3xl">
        Make it even more personal
      </h3>
      <ul className="mx-auto mt-6 grid max-w-5xl gap-3 md:grid-cols-2">
        {ADDON_LIST.map((a) => (
          <li
            key={a.id}
            className="flex items-center justify-between gap-4 rounded-xl bg-white px-5 py-4 ring-1 ring-line"
          >
            <span>
              <span className="font-semibold">{ADDONS[a.id].label}</span>
              <span className="block text-sm text-ink-soft">{a.text}</span>
            </span>
            <span className="font-semibold whitespace-nowrap text-evergreen tabular-nums">
              +{formatPrice(ADDONS[a.id].cents)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-center text-sm text-ink-soft">
        Song, picture book and letter together: {formatPrice(ADDONS.bundle.cents)} (save{" "}
        {formatPrice(BUNDLE_SAVING_CENTS)}). Every movie comes with a printable stocking card.
      </p>
    </Section>
  );
}

function Guarantee() {
  return (
    <section className="bg-cream-deep px-5 py-14 text-center sm:py-20">
      <div className="mx-auto max-w-2xl">
        <ShieldCheck className="mx-auto size-11 text-evergreen" strokeWidth={1.6} aria-hidden />
        <h2 className="mt-3 font-display text-3xl font-semibold text-evergreen sm:text-4xl">
          14-day money-back guarantee
        </h2>
        <p className="mt-3 text-ink-soft sm:text-lg">
          If your movie isn't what you hoped for, tell us within 14 days of delivery and we'll
          refund you in full. No forms, no fuss.
        </p>
        <Cta tone="green" className="mt-8 w-full max-w-xs sm:w-auto sm:max-w-none" />
        <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-ink-soft">
          <Lock className="size-3.5" aria-hidden /> Secure checkout by Stripe · Visa, Mastercard,
          Amex, Apple Pay, Google Pay
        </p>
      </div>
    </section>
  );
}

/** Phones only: the call to action stays in reach while scrolling. */
function MobileBar() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-cream/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_24px_-12px_rgba(0,0,0,0.3)] backdrop-blur sm:hidden">
      <Link
        to="/create"
        className="flex min-h-13 items-center justify-center rounded-full bg-evergreen text-lg font-semibold text-cream"
      >
        Start my free preview
      </Link>
      <p className="mt-1 text-center text-xs text-ink-soft">Free preview · no card needed</p>
    </div>
  );
}
