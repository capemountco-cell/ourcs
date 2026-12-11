// Every model id the app uses, read from env with defaults. Server-side only.
// Ids checked against the live OpenAI API on 2026-12-11 (scripts: see stage 3 notes in
// docs/flow-spec.md). Replicate models: see REPLICATE_PRICES.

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
    /** Keyframes (one per shot) and the preview's hero still. */
    keyframeQuality: (env("OPENAI_KEYFRAME_QUALITY") ?? "high") as ImageQuality,
    /**
     * Keyframes are drawn 16:9 (the model takes any size in multiples of 16), so the
     * animation model, which keeps its input's shape, returns true 16:9 1080p clips.
     */
    keyframeSize: env("OPENAI_KEYFRAME_SIZE") ?? "1920x1088",
    /** Replicate models; input schemas read from the live API on 2026-12-11. */
    /**
     * Seedance 1 Pro (not "Pro Fast"): follows the camera and acting directions far more
     * often. Chosen 2026-12-11 after a side-by-side test. About 2.5x the per-second price.
     */
    i2v: env("REPLICATE_I2V_MODEL") ?? "bytedance/seedance-1-pro",
    i2vResolution: env("REPLICATE_I2V_RESOLUTION") ?? "1080p",
    music: env("REPLICATE_MUSIC_MODEL") ?? "elevenlabs/music",
    song: env("REPLICATE_SONG_MODEL") ?? "minimax/music-1.5",
    /** Parallel image-to-video predictions per order. */
    i2vConcurrency: Number(env("REPLICATE_I2V_CONCURRENCY") ?? 6),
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

/**
 * Replicate price estimates (USD). The prediction API does not return cost, so reports use
 * these. Video rates are third-party listings of Replicate's pricing (2026-12), not verified
 * on Replicate's own page; check the Replicate billing page and adjust.
 */
export const REPLICATE_PRICES: Record<string, { perSecond?: number; perRun?: number }> = {
  "bytedance/seedance-1-pro-fast@480p": { perSecond: 0.015 },
  "bytedance/seedance-1-pro-fast@720p": { perSecond: 0.025 },
  "bytedance/seedance-1-pro-fast@1080p": { perSecond: 0.06 },
  "bytedance/seedance-1-pro@480p": { perSecond: 0.03 },
  "bytedance/seedance-1-pro@1080p": { perSecond: 0.15 },
  "kwaivgi/kling-v2.5-turbo-pro": { perSecond: 0.07 },
  "elevenlabs/music": { perSecond: 0.008 },
  "minimax/music-1.5": { perRun: 0.03 },
};

export function replicateCost(model: string, seconds: number): number {
  const p = REPLICATE_PRICES[model] ?? REPLICATE_PRICES[model.split("@")[0] ?? ""];
  if (!p) return 0;
  return (p.perRun ?? 0) + (p.perSecond ?? 0) * seconds;
}

/** gpt-4o-mini-tts: about $0.015 per minute of speech (estimate from 150 words/minute). */
export const TTS_USD_PER_MINUTE = 0.015;

/**
 * Replicate credit one paid order will use (USD): every story second animated, the score,
 * and the song if bought. For buying credit ahead of production; an estimate from
 * REPLICATE_PRICES, not a bill.
 */
export function replicateEstimate(o: {
  storySeconds: number;
  addons: string[];
  i2v: string;
  i2vResolution: string;
  music: string;
  song: string;
}): number {
  const clips = replicateCost(`${o.i2v}@${o.i2vResolution}`, o.storySeconds);
  const score = replicateCost(o.music, Math.min(300, o.storySeconds + 46));
  const song = o.addons.includes("song") ? replicateCost(o.song, 0) : 0;
  return Math.round((clips + score + song) * 100) / 100;
}
