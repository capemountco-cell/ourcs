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

export type EmailRequest = { email: string; override: boolean };
export type EmailResponse =
  { ok: true; state: DraftState } | { ok: false; reason: "disposable" | "invalid" };

export type LengthRequest = { length: "90s" | "120s" | "180s" };

export type ApiError = { error: string; message: string };
