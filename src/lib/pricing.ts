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
