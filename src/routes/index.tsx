import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpen,
  Camera,
  Clapperboard,
  Gift,
  Lock,
  Mail,
  Menu,
  Moon,
  Music,
  PenLine,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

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
          "Answer a few questions, add a photo or two, and we'll make an animated Christmas movie starring your family. Free preview, no card needed.",
      },
    ],
  }),
  component: Landing,
});

const DEADLINE = orderDeadline(import.meta.env["VITE_ORDER_DEADLINE"] as string | undefined);

function Cta({
  className = "",
  children = "Make my movie",
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      to="/create"
      className={`inline-flex min-h-tap items-center justify-center gap-2 rounded-2xl bg-gold px-7 text-lg font-semibold text-navy shadow-[0_10px_30px_-10px_rgba(244,200,115,0.7)] transition hover:brightness-105 ${className}`}
    >
      {children} <ArrowRight className="size-5" aria-hidden />
    </Link>
  );
}

function Landing() {
  return (
    <div className="bg-cream text-ink">
      <Header />
      <Hero />
      <Sample />
      <BeforeAfter />
      <HowItWorks />
      <Reviews />
      <Dedication />
      <Pricing />
      <Addons />
      <Guarantee />
      <Footer />
    </div>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const links = [
    ["#sample", "Sample movie"],
    ["#how", "How it works"],
    ["#pricing", "Pricing"],
  ] as const;
  return (
    <header
      className={`sticky top-0 z-40 transition-colors ${scrolled || open ? "bg-navy/95 shadow-lg backdrop-blur" : "bg-navy"}`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 text-cream">
        <Link to="/" aria-label={BRAND_NAME}>
          <Logo className="w-14 text-gold" />
        </Link>
        <nav className="hidden gap-6 text-sm font-semibold sm:flex">
          {links.map(([h, l]) => (
            <a key={h} href={h} className="text-cream/80 hover:text-cream">
              {l}
            </a>
          ))}
        </nav>
        <Link
          to="/create"
          className="ml-auto hidden rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-navy sm:inline-flex"
        >
          Make my movie
        </Link>
        <button
          className="ml-auto grid size-11 place-items-center sm:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open ? (
        <nav className="flex flex-col gap-1 px-5 pb-5 text-cream sm:hidden">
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
          <Cta className="mt-2" />
        </nav>
      ) : null}
    </header>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-navy text-cream">
      <img
        src="/examples/scene-rink.webp"
        alt=""
        className="absolute inset-0 -z-10 size-full object-cover opacity-45"
        fetchPriority="high"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-navy/40 via-navy/60 to-navy" />
      <div className="snowfall far" aria-hidden />
      <div className="snowfall" aria-hidden />
      <div className="snowfall near" aria-hidden />
      <div className="absolute inset-0 overflow-hidden" aria-hidden>
        <div className="film-grain" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pt-14 pb-20 md:grid-cols-[1.15fr_0.85fr] md:pt-24 md:pb-28">
        <div className="text-center md:text-left">
          <p className="text-sm font-semibold tracking-[0.18em] text-gold uppercase">
            An animated Christmas movie
          </p>
          <h1 className="mt-3 font-display text-4xl leading-[1.05] font-semibold sm:text-6xl">
            Starring the people you love
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-cream/85 md:mx-0">
            Tell us your story in a few minutes and add a photo or two. We'll turn your family into
            animated characters and make a narrated Christmas movie all about you.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 md:items-start">
            <Cta />
            <p className="flex items-center gap-1.5 text-sm text-cream/80">
              <Sparkles className="size-4 text-gold" aria-hidden /> Free preview, no card needed
            </p>
            <p className="text-sm text-cream/70">
              Order by <strong className="text-cream">{deadlineLabel(DEADLINE)}</strong> for
              delivery before Christmas.
            </p>
          </div>
        </div>
        <div className="relative mx-auto w-56 sm:w-72 md:w-full md:max-w-sm">
          <img
            src="/examples/poster-couple.webp"
            alt="Example movie poster: Matt & Jess, Love Glides Home for Christmas"
            className="w-full rotate-2 rounded-xl shadow-[0_30px_60px_-15px_rgba(0,0,0,0.7)] ring-1 ring-white/10"
          />
          <span className="absolute -bottom-3 -left-3 rounded-full bg-gold px-3 py-1 text-xs font-semibold text-navy">
            Example poster
          </span>
        </div>
      </div>
    </section>
  );
}

function Section({
  id,
  title,
  kicker,
  children,
  dark = false,
}: {
  id?: string;
  title: string;
  kicker?: string;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <section
      id={id}
      className={`scroll-mt-16 px-5 py-16 sm:py-24 ${dark ? "bg-navy text-cream" : ""}`}
    >
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          {kicker ? (
            <p
              className={`text-sm font-semibold tracking-[0.16em] uppercase ${dark ? "text-gold" : "text-gold-deep"}`}
            >
              {kicker}
            </p>
          ) : null}
          <h2 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">{title}</h2>
        </div>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

function Sample() {
  return (
    <Section id="sample" kicker="Watch" title="A sample movie" dark>
      <SampleMovie fallbackPoster="/examples/scene-fireplace.webp" className="mx-auto max-w-4xl" />
      <p className="mt-4 text-center text-sm text-cream/70">
        Every movie is written from your answers: your names, your memories, your inside jokes.
      </p>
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
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {PAIRS.map((p) => (
          <figure key={p.name} className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
            <div className="relative">
              <img
                src={`/examples/${p.art}.webp`}
                alt={`${p.name} as an animated character`}
                className="aspect-[3/4] w-full bg-white object-contain"
                loading="lazy"
              />
              <img
                src={`/examples/${p.photo}.webp`}
                alt={`Photo of ${p.name}`}
                className="absolute top-2 left-2 size-16 rounded-xl object-cover shadow-lg ring-2 ring-white sm:size-20"
                loading="lazy"
              />
            </div>
            <figcaption className="px-3 py-2 text-sm font-semibold">{p.name}</figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-ink-soft">
        Examples made with AI-generated photos, not real customers.
      </p>
    </Section>
  );
}

const STEPS = [
  {
    icon: PenLine,
    title: "You tell the story",
    text: "A few minutes of easy questions about the people in your movie and the moments you share.",
  },
  {
    icon: Camera,
    title: "Photos become characters",
    text: "Add a photo of each person (or describe them) and we draw them as animated characters.",
  },
  {
    icon: Gift,
    title: "Your poster appears instantly",
    text: "See your characters, your movie poster and the story outline before you pay anything.",
  },
  {
    icon: Clapperboard,
    title: "Your movie arrives",
    text: "Approve the script, and your narrated movie is ready within 24 hours, on your own page.",
  },
];

function HowItWorks() {
  return (
    <Section id="how" kicker="How it works" title="Four steps to your movie">
      <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="rounded-2xl bg-paper p-5 ring-1 ring-line">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-navy font-display text-lg font-semibold text-gold">
                {i + 1}
              </span>
              <s.icon className="size-6 text-evergreen" aria-hidden />
            </div>
            <h3 className="mt-4 font-display text-xl font-semibold">{s.title}</h3>
            <p className="mt-1 text-ink-soft">{s.text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-10 text-center">
        <Cta />
      </div>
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
    <li className="rounded-2xl bg-paper p-5 ring-1 ring-line">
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

function Dedication() {
  return (
    <Section kicker="The last scene" title="It ends with your dedication" dark>
      <div className="grid items-center gap-8 md:grid-cols-2">
        <div className="rounded-2xl bg-[#0e1320] p-8 text-center shadow-2xl ring-1 ring-white/10">
          <p className="font-display text-sm text-gold italic">Starring</p>
          <p className="mt-1 font-display text-2xl font-semibold">Matt · Jess · Butter</p>
          <p className="mt-6 font-display text-sm text-gold italic">With love from</p>
          <p className="mt-1 font-display text-2xl font-semibold">Matt</p>
          <p className="mt-8 font-display text-cream/80 italic">
            “Ten Christmases together, and every one has been better than the last…”
          </p>
        </div>
        <div>
          <p className="text-lg text-cream/85">
            Your names roll in the end credits, with a dedication from you. Add a letter and it
            appears on screen and is read aloud by the narrator. Add a song and it plays under the
            credits, written about your family.
          </p>
          <ul className="mt-6 space-y-3 text-cream/85">
            <li className="flex gap-3">
              <Mail className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden /> Your letter, read
              aloud
            </li>
            <li className="flex gap-3">
              <Music className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden /> Your own song in
              the end credits
            </li>
          </ul>
        </div>
      </div>
    </Section>
  );
}

function Pricing() {
  return (
    <Section id="pricing" kicker="Pricing" title="One movie, three lengths">
      <div className="grid gap-5 sm:grid-cols-3">
        {LENGTHS.map((l, i) => (
          <div
            key={l.id}
            className={`relative rounded-2xl p-6 text-center ring-1 ${i === 1 ? "bg-navy text-cream ring-navy" : "bg-paper ring-line"}`}
          >
            {i === 1 ? (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold px-3 py-1 text-xs font-semibold text-navy">
                Recommended
              </span>
            ) : null}
            <p className="font-display text-4xl font-semibold">
              {l.short[0]} <span className="text-xl">{l.short[1]}</span>
            </p>
            <p className="mt-3 text-3xl font-semibold tabular-nums">{formatPrice(l.cents)}</p>
            <p className={`mt-2 text-sm ${i === 1 ? "text-cream/75" : "text-ink-soft"}`}>
              {l.shots} animated scenes, narrated, with music. HD download.
            </p>
          </div>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-ink-soft">
        One-time payment. You see your characters and poster first, free.
      </p>
    </Section>
  );
}

function Addons() {
  const items = [
    {
      icon: Music,
      id: "song" as const,
      text: "An original song about your family, playing under the credits.",
    },
    {
      icon: BookOpen,
      id: "picture_book" as const,
      text: "A printable picture book of your movie: its scenes and its story.",
    },
    {
      icon: Mail,
      id: "letter" as const,
      text: "Your own words at the end, on screen and read aloud.",
    },
    {
      icon: Moon,
      id: "bedtime_story" as const,
      text: "For kids' movies: a longer bedtime story starring your child, as audio.",
    },
  ];
  return (
    <section className="px-5 pb-16 sm:pb-24">
      <div className="mx-auto max-w-5xl">
        <h2 className="text-center font-display text-2xl font-semibold sm:text-3xl">
          Make it even more personal
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {items.map((a) => (
            <li key={a.id} className="flex gap-4 rounded-2xl bg-paper p-5 ring-1 ring-line">
              <a.icon className="size-7 shrink-0 text-evergreen" aria-hidden />
              <div>
                <p className="font-semibold">
                  {ADDONS[a.id].label}{" "}
                  <span className="font-normal text-ink-soft tabular-nums">
                    +{formatPrice(ADDONS[a.id].cents)}
                  </span>
                </p>
                <p className="text-sm text-ink-soft">{a.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-center text-sm text-ink-soft">
          Song, picture book and letter together: {formatPrice(ADDONS.bundle.cents)} (save{" "}
          {formatPrice(BUNDLE_SAVING_CENTS)}). Every movie comes with a printable stocking card with
          a QR code to watch it.
        </p>
      </div>
    </section>
  );
}

function Guarantee() {
  const badges = ["Visa", "Mastercard", "American Express", "Apple Pay", "Google Pay"];
  return (
    <section className="bg-cream-deep px-5 py-16">
      <div className="mx-auto max-w-3xl text-center">
        <ShieldCheck className="mx-auto size-12 text-evergreen" aria-hidden />
        <h2 className="mt-3 font-display text-3xl font-semibold">14-day money-back guarantee</h2>
        <p className="mt-3 text-ink-soft">
          If your movie isn't what you hoped for, tell us within 14 days of delivery and we'll
          refund you in full. No forms, no fuss.
        </p>
        <Cta className="mt-8" />
        <p className="mt-2 text-sm text-ink-soft">Free preview, no card needed</p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
          {badges.map((b) => (
            <span
              key={b}
              className="rounded-lg bg-paper px-3 py-1.5 text-xs font-semibold text-ink-soft ring-1 ring-line"
            >
              {b}
            </span>
          ))}
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-soft">
          <Lock className="size-3.5" aria-hidden /> Secure checkout by Stripe. We never see your
          card.
        </p>
      </div>
    </section>
  );
}
