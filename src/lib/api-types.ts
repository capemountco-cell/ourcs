// Request/response shapes of the xmas-api edge function, shared with the browser.

import type { ScreenInput } from "./funnel/apply";
import type { Answers } from "./funnel/types";

export type DraftState = {
  answers: Answers;
  /** First unanswered node, null when the funnel is complete. */
  current: string | null;
  previewToken: string;
  status: string;
  /** Short-lived signed URLs of uploaded photos, by person key. */
  photos: Record<string, string>;
};

export type InitResponse = DraftState & { draftKey?: string };

export type AnswerRequest = { node: string; input: ScreenInput };

export type UploadUrlRequest = {
  person: string;
  contentType: string;
  purpose: "source" | "adjust";
};
export type UploadUrlResponse = { path: string; signedUrl: string };

export type GenItemStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type CharacterView = {
  personKey: string;
  name: string;
  kind: "human" | "dog" | "cat";
  progress: number;
  status: GenItemStatus;
  /** Signed URL (changes on every poll), or "mock:human" | "mock:dog" | "mock:cat" in mock mode. */
  image: string | null;
  /** Stable id of the image; changes only when the drawing changes. */
  imageId: string | null;
  canRedraw: boolean;
  /** Set when we drew from a description because the photo could not be used. */
  notice: string | null;
};

export type PosterView = {
  title: string;
  tagline: string;
  progress: number;
  status: GenItemStatus;
  image: string | null; // "mock:poster" in mock mode
  imageId: string | null;
};

export type GenerationStatus = {
  story: { progress: number; status: GenItemStatus };
  characters: CharacterView[];
  poster: PosterView | null;
};

export type StartRequest = { turnstileToken?: string };
export type RetryRequest = { step: "story" | "characters" | "poster"; person?: string };

export type AdjustRequest = { person: string; paths: string[] };

export type LengthRequest = { length: "90s" | "120s" | "180s" };

export type ApiError = { error: string; message: string };

// ----------------------------------------------------------------------------- preview + orders

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "writing_script"
  | "review_script"
  | "animating"
  | "delivered"
  | "refunded"
  | "failed";

export type ReviewView = {
  author: string;
  relation: string;
  rating: number;
  title: string;
  body: string;
  verified: boolean;
  date: string;
  image: string | null;
};

/** Everything /p/[token] shows. The token in the link is the only key. */
export type PreviewView = {
  branch: "partner" | "child" | "grandchild";
  /** Names for "Once upon a time, Matt and Jess". */
  names: string[];
  title: string;
  tagline: string;
  synopsis: string | null;
  chapters: { title: string; quote: string }[];
  poster: string | null;
  characters: { name: string; kind: "human" | "dog" | "cat"; image: string | null }[];
  length: "90s" | "120s" | "180s" | null;
  /** Bedtime story is offered for kid movies only. */
  kids: boolean;
  extraKids: number;
  /** ISO time; orders after it are still taken, but Christmas delivery is not promised. */
  deadline: string;
  reviews: ReviewView[];
  /** Set once an order exists; paid orders link to their order page. */
  order: { token: string; status: OrderStatus } | null;
};

export type CheckoutRequest = { token: string; length: string; addons: string[] };
export type CheckoutResponse = { url: string };

export type OrderView = {
  status: OrderStatus;
  title: string;
  poster: string | null;
  previewToken: string;
  length: "90s" | "120s" | "180s";
  items: { label: string; unitCents: number; qty: number }[];
  totalCents: number;
  paidAt: string | null;
};
