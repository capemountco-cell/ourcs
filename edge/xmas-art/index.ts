// Owner-only image generation for the app's own illustrations (answer cards, waiting
// scene). Called by scripts/generate-option-art.ts with the XMAS_ART_KEY secret; never
// from the browser. Returns the image bytes.

const KEY = Deno.env.get("XMAS_ART_KEY");

Deno.serve(async (req) => {
  if (!KEY || req.headers.get("x-art-key") !== KEY)
    return new Response("not found", { status: 404 });
  const {
    prompt,
    size = "1024x1024",
    quality = "high",
    model = "gpt-image-2.6-flare",
  } = (await req.json().catch(() => ({}))) as Record<string, string>;
  if (!prompt) return new Response("prompt required", { status: 400 });
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      authorization: `Bearer ${Deno.env.get("OPENAI_API_KEY")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt,
      size,
      quality,
      output_format: "png",
      background: "opaque",
    }),
  });
  const j = (await res.json()) as {
    data?: { b64_json?: string }[];
    usage?: unknown;
    error?: unknown;
  };
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) return new Response(JSON.stringify(j.error ?? j), { status: 502 });
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Response(bytes, {
    headers: { "content-type": "image/png", "x-usage": JSON.stringify(j.usage ?? {}) },
  });
});
