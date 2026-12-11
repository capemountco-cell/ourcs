// Every model id the app uses, read from env with defaults. Server-side only.
// Ids checked against the live OpenAI API on 2026-12-11 (scripts: see stage 3 notes in
// docs/flow-spec.md). Replicate ids are pinned in stage 6, after fetching each model's
// input schema.

type Env = (key: string) => string | undefined;

export function models(env: Env) {
  const image = env("OPENAI_IMAGE_MODEL") ?? "gpt-image-2.6-flare";
  return {
    /** Story outline, photo descriptions (vision). */
    text: env("OPENAI_TEXT_MODEL") ?? "gpt-5.5",
    /** Characters and redraws. gpt-image-2.x rejects input_fidelity, so we never send it. */
    image,
    poster: env("OPENAI_POSTER_MODEL") ?? image,
    imageQuality: (env("OPENAI_IMAGE_QUALITY") ?? "medium") as ImageQuality,
    posterQuality: (env("OPENAI_POSTER_QUALITY") ?? "high") as ImageQuality,
    tts: env("OPENAI_TTS_MODEL") ?? "gpt-4o-mini-tts",
    moderation: env("OPENAI_MODERATION_MODEL") ?? "omni-moderation-latest",
    i2v: env("REPLICATE_I2V_MODEL") ?? "",
    music: env("REPLICATE_MUSIC_MODEL") ?? "",
    song: env("REPLICATE_SONG_MODEL") ?? "",
  };
}

export type ImageQuality = "low" | "medium" | "high";

/**
 * USD per 1M tokens, from OpenAI's pricing page as of 2026-12 (via published rates;
 * re-check when models change). Unknown models cost 0 in reports and are logged.
 */
export const PRICES: Record<
  string,
  { in: number; out: number; imageIn?: number; imageOut?: number }
> = {
  "gpt-5.5": { in: 5, out: 30 },
  "gpt-image-2.6-flare": { in: 5, out: 0, imageIn: 8, imageOut: 30 },
  "gpt-image-2.6-sunburst": { in: 5, out: 0, imageIn: 8, imageOut: 30 },
};

/** Price lookup that also matches dated snapshots ("gpt-5.5-2026-04-23"). */
export function priceOf(model: string) {
  if (PRICES[model]) return PRICES[model];
  const base = Object.keys(PRICES).find((k) => model.startsWith(`${k}-`));
  return base ? PRICES[base] : undefined;
}

export type TokenUsage = {
  input_tokens?: number;
  output_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number; cached_tokens?: number };
  output_tokens_details?: { text_tokens?: number; image_tokens?: number };
};

/** USD for one call from its usage block. */
export function costOf(model: string, u: TokenUsage | undefined): number {
  const p = priceOf(model);
  if (!p || !u) return 0;
  const inImg = u.input_tokens_details?.image_tokens ?? 0;
  const inText = (u.input_tokens ?? 0) - inImg;
  const outImg = u.output_tokens_details?.image_tokens ?? 0;
  const outText = (u.output_tokens ?? 0) - outImg;
  const usd =
    inText * p.in + inImg * (p.imageIn ?? p.in) + outText * p.out + outImg * (p.imageOut ?? p.out);
  return usd / 1_000_000;
}
