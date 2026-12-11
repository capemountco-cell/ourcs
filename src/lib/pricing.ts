// All prices and the order deadline. The server computes totals from this file
// (stage 4); the browser only displays them.

export type Length = "90s" | "120s" | "180s";
export type AddonId = "song" | "picture_book" | "letter" | "bedtime_story" | "bundle";

export const CURRENCY = "usd";

export const LENGTHS: {
  id: Length;
  label: string;
  short: [string, string];
  cents: number;
  frames: number;
  shots: number;
}[] = [
  { id: "90s", label: "90 seconds", short: ["90", "seconds"], cents: 4990, frames: 2, shots: 15 },
  { id: "120s", label: "2 minutes", short: ["2", "minutes"], cents: 5990, frames: 3, shots: 20 },
  { id: "180s", label: "3 minutes", short: ["3", "minutes"], cents: 6990, frames: 5, shots: 30 },
];

export const ADDONS: Record<
  AddonId,
  { label: string; cents: number; kidsOnly?: boolean; includes?: AddonId[] }
> = {
  song: { label: "Your own song in the end credits", cents: 2490 },
  picture_book: { label: "Your picture book", cents: 1490 },
  letter: { label: "Your letter at the end", cents: 990 },
  bedtime_story: { label: "Bedtime audio story", cents: 1290, kidsOnly: true },
  bundle: {
    label: "All three together",
    cents: 3990,
    includes: ["song", "picture_book", "letter"],
  },
};

export const EXTRA_KID_CENTS = 490;

export const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Order deadline. ORDER_DEADLINE env (ISO with offset) overrides; default Dec 21 23:59 America/Los_Angeles. */
export function orderDeadline(env?: string): Date {
  const iso = env || `${new Date().getUTCFullYear()}-12-21T23:59:00-08:00`;
  return new Date(iso);
}

export const BUNDLE_PARTS: AddonId[] = ["song", "picture_book", "letter"];
/** What the bundle saves against buying its three parts (9.80). */
export const BUNDLE_SAVING_CENTS =
  BUNDLE_PARTS.reduce((s, a) => s + ADDONS[a].cents, 0) - ADDONS.bundle.cents;

export const isLength = (v: unknown): v is Length => LENGTHS.some((l) => l.id === v);

/**
 * Clean a basket of add-ons: drop unknown ids and duplicates, drop the bedtime story outside kid
 * movies, and fold the three bundle parts into the bundle (ticked together or by hand).
 */
export function normalizeAddons(raw: unknown, kids: boolean): AddonId[] {
  const ids = new Set(
    (Array.isArray(raw) ? raw : []).filter(
      (a): a is AddonId => typeof a === "string" && a in ADDONS,
    ),
  );
  if (!kids) ids.delete("bedtime_story");
  if (ids.has("bundle") || BUNDLE_PARTS.every((a) => ids.has(a))) {
    BUNDLE_PARTS.forEach((a) => ids.delete(a));
    ids.add("bundle");
  }
  const order: AddonId[] = ["bundle", "song", "picture_book", "letter", "bedtime_story"];
  return order.filter((a) => ids.has(a));
}

export type LineItem = { id: string; label: string; unitCents: number; qty: number };

export type Quote = {
  length: Length;
  addons: AddonId[];
  /** Add-ons with the bundle expanded into its parts: what we have to make. */
  deliverables: Exclude<AddonId, "bundle">[];
  extraKids: number;
  items: LineItem[];
  totalCents: number;
};

/** The one price calculation. The server charges exactly this; the browser only shows it. */
export function quote(input: {
  length: Length;
  addons: unknown;
  extraKids: number;
  kids: boolean;
}): Quote {
  const len = LENGTHS.find((l) => l.id === input.length);
  if (!len) throw new Error(`Unknown length ${input.length}`);
  const addons = normalizeAddons(input.addons, input.kids);
  const extraKids = Math.max(0, Math.floor(input.extraKids));
  const items: LineItem[] = [
    {
      id: `movie_${len.id}`,
      label: `Your Christmas movie (${len.label})`,
      unitCents: len.cents,
      qty: 1,
    },
    ...addons.map((a) => ({ id: a, label: ADDONS[a].label, unitCents: ADDONS[a].cents, qty: 1 })),
  ];
  if (extraKids > 0)
    items.push({
      id: "extra_kids",
      label: extraKids === 1 ? "Extra child in the movie" : "Extra children in the movie",
      unitCents: EXTRA_KID_CENTS,
      qty: extraKids,
    });
  const deliverables = addons.flatMap((a) =>
    a === "bundle" ? BUNDLE_PARTS : [a],
  ) as Quote["deliverables"];
  return {
    length: len.id,
    addons,
    deliverables,
    extraKids,
    items,
    totalCents: items.reduce((s, i) => s + i.unitCents * i.qty, 0),
  };
}

/** "Order by December 21, 11:59 p.m. PT" style date for the banner. */
export function deadlineLabel(d: Date): string {
  const day = d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "America/Los_Angeles",
  });
  const time = d
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/Los_Angeles",
    })
    .replace("AM", "a.m.")
    .replace("PM", "p.m.");
  return `${day}, ${time} PT`;
}
