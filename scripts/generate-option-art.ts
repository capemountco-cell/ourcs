// Generates the app's own illustrations (answer cards, waiting scene) with the image
// model, through the owner-only xmas-art edge function, and writes them into public/.
//
//   XMAS_ART_KEY=... bun scripts/generate-option-art.ts [--only who_for,kid_setting/dragons,waiting] [--force]
//
// No real people: every prompt describes made-up animated characters. Re-run with --only to
// redo one image; existing files are skipped unless --force.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { SUPABASE_URL } from "../src/lib/config";

/** Shared look: matches the character style so cards and characters feel like one film. */
const STYLE =
  "Stylised 3D animated family-film illustration, warm and cosy, soft global illumination, " +
  "rounded appealing shapes. Palette: deep evergreen, midnight navy, warm cream, with small gold " +
  "highlights and touches of red. Simple composition centred on one clear idea, readable as a " +
  "small square thumbnail. No text, letters, logos or watermarks.";

type Art = { out: string; prompt: string; size: "1024x1024" | "1536x1024"; px: [number, number] };

const card = (group: string, id: string, scene: string): Art => ({
  out: `public/options/${group}/${id}.webp`,
  prompt: `${scene} ${STYLE}`,
  size: "1024x1024",
  px: [384, 384],
});

export const ART: Record<string, Art> = {
  // Step 1: who is this movie for?
  "who_for/boyfriend_husband": card(
    "who_for",
    "boyfriend_husband",
    "A smiling young man in a cosy knit sweater holding a small wrapped Christmas present, " +
      "seen from the waist up, soft snowy window light behind him.",
  ),
  "who_for/girlfriend_wife": card(
    "who_for",
    "girlfriend_wife",
    "A smiling young woman in a winter scarf holding a mug of cocoa, seen from the waist up, " +
      "fairy lights softly blurred behind her.",
  ),
  "who_for/child": card(
    "who_for",
    "child",
    "A happy small child in pyjamas sitting by a decorated Christmas tree, hugging a teddy bear.",
  ),
  "who_for/grandchild": card(
    "who_for",
    "grandchild",
    "A grandmother and a small grandchild baking Christmas cookies together at a cosy kitchen " +
      "table, flour and cookie cutters, warm light.",
  ),
  // Kids: setting (one sample before the rest)
  "kid_setting/dragons": card(
    "kid_setting",
    "dragons",
    "A friendly little green dragon curled around the tower of a snowy fairy-tale castle at dusk, " +
      "lit windows.",
  ),
  // Characters screen: shown while we draw
  waiting: {
    out: "public/art/waiting.webp",
    prompt:
      "Inside a small cosy animation studio at night: a wooden drawing desk under a warm lamp, " +
      "pencil sketches of cheerful cartoon characters pinned to the wall, a steaming mug, and a " +
      `big window with snow falling over a little village outside. No people. ${STYLE}`,
    size: "1536x1024",
    px: [1200, 900], // cropped to 4:3
  },
};

// ----------------------------------------------------------------------------- run

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.split(",") : undefined;
const force = args.includes("--force");
const key = process.env["XMAS_ART_KEY"];
if (!key) throw new Error("XMAS_ART_KEY is not set");

const wanted = Object.entries(ART).filter(
  ([id]) => !only || only.some((o) => id === o || id.startsWith(`${o}/`)),
);

async function one(id: string, a: Art) {
  if (existsSync(a.out) && !force) return console.log(`skip ${id} (exists)`);
  const t0 = Date.now();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/xmas-art`, {
    method: "POST",
    headers: { "x-art-key": key!, "content-type": "application/json" },
    body: JSON.stringify({ prompt: a.prompt, size: a.size, quality: "high" }),
  });
  if (!res.ok) throw new Error(`${id}: ${res.status} ${await res.text()}`);
  const png = `scratch/art/${id.replace(/\//g, "__")}.png`;
  mkdirSync(dirname(png), { recursive: true });
  writeFileSync(png, new Uint8Array(await res.arrayBuffer()));
  mkdirSync(dirname(a.out), { recursive: true });
  // Resize (centre-crop to the target ratio) and encode WebP.
  execFileSync("python3", [
    "-c",
    `import sys
from PIL import Image, ImageOps
im = Image.open(sys.argv[1]).convert("RGB")
im = ImageOps.fit(im, (int(sys.argv[3]), int(sys.argv[4])), Image.LANCZOS)
im.save(sys.argv[2], "WEBP", quality=86, method=6)`,
    png,
    a.out,
    String(a.px[0]),
    String(a.px[1]),
  ]);
  console.log(
    `ok ${id} -> ${a.out} (${((Date.now() - t0) / 1000).toFixed(0)}s, usage ${res.headers.get("x-usage")})`,
  );
}

// A few at a time keeps within the image rate limit.
for (let i = 0; i < wanted.length; i += 3) {
  await Promise.all(wanted.slice(i, i + 3).map(([id, a]) => one(id, a)));
}
