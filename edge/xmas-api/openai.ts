// Thin OpenAI client for the edge function: structured text (Responses API), photo
// description (vision), image generation and edits. Every call returns its usage so
// the caller can record the cost.

import type { TokenUsage } from "../../src/lib/ai/models";

const BASE = "https://api.openai.com/v1";
const key = () => {
  const k = Deno.env.get("OPENAI_API_KEY");
  if (!k) throw new Error("OPENAI_API_KEY is not set");
  return k;
};

export type Call<T> = { value: T; model: string; usage: TokenUsage | undefined; ms: number };

/** OpenAI said no on safety grounds (as opposed to a bug or an outage). */
export class Refusal extends Error {}
/** Worth retrying later: rate limit, timeout, 5xx. */
export class Transient extends Error {}

/** The parts of OpenAI responses we read. */
type Reply = {
  model?: string;
  usage?: TokenUsage;
  output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  data?: { b64_json?: string }[];
  error?: { code?: string; type?: string; message?: string };
};

async function send(
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ j: Reply; ms: number }> {
  const t0 = Date.now();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${key()}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Transient(`openai ${path}: ${e instanceof Error ? e.message : e}`);
  }
  const j = (await res.json().catch(() => ({}))) as Reply;
  if (!res.ok) {
    const err = j.error ?? {};
    const text = `${err.code ?? ""} ${err.type ?? ""} ${err.message ?? ""}`;
    if (res.status === 429 || res.status >= 500)
      throw new Transient(`openai ${res.status}: ${text}`);
    if (/moderation|safety|content.?policy|policy.?violation/i.test(text))
      throw new Refusal(text.trim());
    throw new Error(`openai ${res.status}: ${text}`);
  }
  return { j, ms: Date.now() - t0 };
}

function outputText(j: Reply): { text: string; refusal: string | undefined } {
  let text = "";
  let refusal: string | undefined;
  for (const o of j.output ?? []) {
    if (o.type !== "message") continue;
    for (const c of o.content ?? []) {
      if (c.type === "output_text") text += c.text ?? "";
      if (c.type === "refusal") refusal = c.refusal;
    }
  }
  return { text, refusal };
}

/** JSON-schema structured output from the Responses API. */
export async function structured<T>(o: {
  model: string;
  instructions: string;
  input: string;
  name: string;
  schema: object;
}): Promise<Call<T>> {
  const { j, ms } = await send(
    "/responses",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        instructions: o.instructions,
        input: o.input,
        text: { format: { type: "json_schema", name: o.name, strict: true, schema: o.schema } },
      }),
    },
    120_000,
  );
  const { text, refusal } = outputText(j);
  if (refusal) throw new Refusal(refusal);
  return { value: JSON.parse(text) as T, model: j.model ?? o.model, usage: j.usage, ms };
}

/** One-sentence neutral appearance description of a photo, for the refusal fallback. */
export async function describePhoto(o: {
  model: string;
  instructions: string;
  image: Blob;
}): Promise<Call<string>> {
  const b64 = await toBase64(o.image);
  const { j, ms } = await send(
    "/responses",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        instructions: o.instructions,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Describe this person's appearance." },
              {
                type: "input_image",
                image_url: `data:${o.image.type || "image/jpeg"};base64,${b64}`,
              },
            ],
          },
        ],
      }),
    },
    60_000,
  );
  const { text, refusal } = outputText(j);
  if (refusal || !text.trim() || /^unclear\.?$/i.test(text.trim()))
    throw new Refusal(refusal ?? "no description");
  return { value: text.trim(), model: j.model ?? o.model, usage: j.usage, ms };
}

/** JSON-schema structured output about one image. */
export async function inspectImage<T>(o: {
  model: string;
  instructions: string;
  prompt: string;
  image: Blob;
  name: string;
  schema: object;
}): Promise<Call<T>> {
  const b64 = await toBase64(o.image);
  const { j, ms } = await send(
    "/responses",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        instructions: o.instructions,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: o.prompt },
              {
                type: "input_image",
                image_url: `data:${o.image.type || "image/jpeg"};base64,${b64}`,
                detail: "low",
              },
            ],
          },
        ],
        text: { format: { type: "json_schema", name: o.name, strict: true, schema: o.schema } },
      }),
    },
    30_000,
  );
  const { text, refusal } = outputText(j);
  if (refusal) throw new Refusal(refusal);
  return { value: JSON.parse(text) as T, model: j.model ?? o.model, usage: j.usage, ms };
}

type ImageOpts = { model: string; prompt: string; quality: string; size?: string };

function imageOut(j: Reply, model: string, ms: number): Call<Uint8Array> {
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error("openai image: no image in response");
  return { value: fromBase64(b64), model: j.model ?? model, usage: j.usage, ms };
}

export async function generateImage(o: ImageOpts): Promise<Call<Uint8Array>> {
  const { j, ms } = await send(
    "/images/generations",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        prompt: o.prompt,
        size: o.size ?? "1024x1536",
        quality: o.quality,
        output_format: "webp",
        background: "opaque",
        moderation: "auto",
      }),
    },
    180_000,
  );
  return imageOut(j, o.model, ms);
}

/** Image from reference images (up to 16). gpt-image-2.x: no input_fidelity. */
export async function editImage(o: ImageOpts & { images: Blob[] }): Promise<Call<Uint8Array>> {
  const fd = new FormData();
  fd.append("model", o.model);
  fd.append("prompt", o.prompt);
  fd.append("size", o.size ?? "1024x1536");
  fd.append("quality", o.quality);
  fd.append("output_format", "webp");
  fd.append("background", "opaque");
  fd.append("moderation", "auto");
  o.images.slice(0, 16).forEach((b, i) => {
    const type = b.type || "image/jpeg";
    fd.append("image[]", new File([b], `ref-${i}.${type.split("/")[1] ?? "jpg"}`, { type }));
  });
  const { j, ms } = await send("/images/edits", { method: "POST", body: fd }, 180_000);
  return imageOut(j, o.model, ms);
}

async function toBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Text to speech (MP3). The speech endpoint returns no usage; callers estimate cost. */
export async function speech(o: {
  model: string;
  voice: string;
  instructions: string;
  input: string;
}): Promise<Call<Uint8Array>> {
  const t0 = Date.now();
  let res: Response;
  try {
    res = await fetch(`${BASE}/audio/speech`, {
      method: "POST",
      headers: { authorization: `Bearer ${key()}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        voice: o.voice,
        instructions: o.instructions,
        input: o.input,
        response_format: "mp3",
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    throw new Transient(`openai speech: ${e instanceof Error ? e.message : e}`);
  }
  if (!res.ok) {
    const text = await res.text();
    if (res.status === 429 || res.status >= 500)
      throw new Transient(`openai speech ${res.status}: ${text.slice(0, 200)}`);
    throw new Error(`openai speech ${res.status}: ${text.slice(0, 300)}`);
  }
  return {
    value: new Uint8Array(await res.arrayBuffer()),
    model: o.model,
    usage: undefined,
    ms: Date.now() - t0,
  };
}
