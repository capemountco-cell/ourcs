// Every model id the app uses, read from env with defaults. Server-side only.
// Replicate ids are pinned in stage 6, after fetching each model's input schema.

type Env = (key: string) => string | undefined;

export function models(env: Env) {
  return {
    text: env("OPENAI_TEXT_MODEL") ?? "gpt-5.2",
    image: env("OPENAI_IMAGE_MODEL") ?? "gpt-image-1.5",
    tts: env("OPENAI_TTS_MODEL") ?? "gpt-4o-mini-tts",
    moderation: env("OPENAI_MODERATION_MODEL") ?? "omni-moderation-latest",
    i2v: env("REPLICATE_I2V_MODEL") ?? "",
    music: env("REPLICATE_MUSIC_MODEL") ?? "",
    song: env("REPLICATE_SONG_MODEL") ?? "",
  };
}
