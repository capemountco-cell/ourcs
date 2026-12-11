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

type Art = {
  out: string;
  prompt: string;
  size: "1024x1024" | "1536x1024" | "1024x1536";
  px: [number, number];
};

const card = (group: string, id: string, scene: string): Art => ({
  out: `public/options/${group}/${id}.webp`,
  prompt: `${scene} ${STYLE}`,
  size: "1024x1024",
  px: [384, 384],
});

const group = (g: string, scenes: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(scenes).map(([id, scene]) => [`${g}/${id}`, card(g, id, scene)]),
  );

/** Example photos for the photo step's tips (realistic, not the illustration style). */
const photoTip = (id: string, scene: string): Record<string, Art> => ({
  [`tips/${id}`]: {
    out: `public/examples/tips/${id}.webp`,
    prompt: `${scene} Photorealistic, ordinary phone camera look, no text, no watermark.`,
    size: "1024x1536",
    px: [480, 640], // cropped to 3:4
  },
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
  // Kids: setting
  "kid_setting/dragons": card(
    "kid_setting",
    "dragons",
    "A friendly little green dragon curled around the tower of a snowy fairy-tale castle at dusk, " +
      "lit windows.",
  ),
  // Partner branch. Couples are shown as objects, hands or two bundled-up figures from behind,
  // so any couple can see themselves in the card.
  ...group("p_occasion", {
    christmas:
      "A small decorated Christmas tree with two wrapped presents beneath it tied with gold ribbon, snow at a window behind.",
    say_i_love_you:
      "A handwritten love note in a red envelope sealed with a heart, beside a sprig of mistletoe on a cream table.",
    birthday: "A cosy birthday cake with lit candles and a small wrapped gift, warm glow.",
    anniversary: "Two champagne glasses clinking over a candlelit table with a small red rose.",
    wedding_anniversary:
      "Two gold wedding rings resting on an open velvet box beside a single white rose.",
    just_because:
      "A small bunch of wildflowers tied with a ribbon, left on a doorstep in the snow.",
  }),
  ...group("p_met", {
    work: "Two coffee mugs side by side on neighbouring office desks, a small heart drawn in the steam.",
    friends:
      "A cosy dinner party table with a group of friends' raised glasses, seen as warm blurred shapes, two glasses touching in the centre.",
    online:
      "A smartphone glowing on a cosy sofa cushion, a heart-shaped notification bubble floating above it.",
    school:
      "A stack of college books and a scarf on a library table, two pencils crossed like a heart.",
    party:
      "A glittering disco ball above an empty dance floor, fairy lights, paper lanterns and falling confetti. No people.",
    vacation:
      "Two beach chairs under a striped umbrella facing a sunset over the sea, a suitcase with travel stickers beside them.",
    elsewhere:
      "A winding snowy path through a little village lit by lamp-posts, with a glowing heart-shaped star above.",
  }),
  ...group("p_start", {
    first_sight:
      "Two figures in bundled winter coats and hats seen from behind on a snowy bridge, a burst of glowing hearts and sparkles between them.",
    friends_first:
      "Two gloved hands holding steaming mugs of cocoa, one small heart rising in the steam.",
    fate: "Two red ribbons drifting across a starry winter night sky and tying together in a glowing bow above a snowy village. No people or animals.",
    took_a_while:
      "An hourglass with snow instead of sand and a tiny red heart resting at the bottom, beside a calendar.",
  }),
  ...group("p_laugh", {
    nervous:
      "A teacup knocked over on a cafe table with a spilled sugar bowl and a crumpled napkin, comic and endearing.",
    first_date:
      "A slightly burnt dinner on a plate with a little puff of smoke and two forks, candlelight, comically endearing.",
    quirk:
      "A pair of mismatched funny Christmas socks on a cosy rug next to a mug, playful and endearing.",
    pet: "A mischievous puppy tangled in Christmas tree lights with a toppled ornament, comic and adorable.",
    misunderstanding:
      "Two mobile phones lying screen-up on a cosy table with crossed speech bubbles above them showing a question mark and a heart. Screens show only bubbles, no faces or people.",
  }),
  ...group("p_sums", {
    laughing:
      "Two snowmen leaning towards each other, laughing, with knitted scarves blowing in the wind.",
    traveling:
      "A vintage suitcase covered in travel stickers with a folded map and a camera, a snowy train window behind.",
    cozy: "A sofa by a crackling fireplace with a knitted blanket, two mugs of cocoa and a cat asleep.",
    cooking: "Two aprons hanging in a warm kitchen above a bubbling pot and a tray of gingerbread.",
    there: "Two gloved hands holding each other in the falling snow, warm light.",
    family:
      "A row of Christmas stockings of different sizes hanging over a fireplace, including a small paw-print one.",
  }),
  ...group("p_feel", {
    love: "A glowing red heart-shaped ornament hanging on a pine branch, sparkling.",
    grateful: "A handwritten thank-you card propped against a candle, with a sprig of holly.",
    anything:
      "Two adult figures in long winter coats seen from behind, standing on a snowy mountain top under a starry sky, holding hands; tall grown-up proportions.",
    best_to_come:
      "A snowy path leading towards a sunrise over gentle hills, two sets of footprints side by side.",
  }),
  ...group("p_tone", {
    romantic:
      "A candlelit table for two by a frosty window with a red rose and soft snowfall outside.",
    funny: "A snowman with a lopsided carrot nose and a goofy grin wearing a party hat.",
    adventurous:
      "A cosy hot-air balloon with an empty basket rising over snowy mountains at sunrise. No people.",
  }),
  // Child branch
  ...group("kid_occasion", {
    christmas:
      "A child's Christmas stocking overflowing with small toys and a candy cane, by a decorated tree.",
    birthday: "A colourful birthday cake with candles and balloons, sprinkles, joyful.",
    proud: "A shiny gold star medal on a red ribbon resting on a child's drawing, sparkles.",
    say_i_love_you: "A teddy bear holding a big red heart, sitting on a cosy bed.",
    just_because:
      "A small wrapped surprise present with a curly ribbon and a little bunch of balloons.",
  }),
  ...group("kid_setting", {
    pirates:
      "A friendly little pirate ship with patched sails on sparkling blue waves, a treasure island in the distance.",
    forest:
      "An enchanted forest glade with glowing mushrooms, a deer, a fox and a rabbit, fireflies in the air.",
    space: "A little rocket ship flying past colourful ringed planets and twinkling stars.",
  }),
  ...group("kid_loves", {
    animals: "A cheerful puppy, kitten and bunny sitting together in the snow.",
    vehicles: "A red toy car, a yellow dump truck and a little steam train on a wooden track.",
    knights: "A toy knight's helmet and a sparkly princess crown beside a small toy castle.",
    space: "A toy astronaut helmet beside a little rocket and a glowing moon.",
    drawing: "Crayons, paint pots and a colourful child's drawing of a rainbow on a table.",
    music: "A little drum, a toy xylophone and musical notes floating in the air, joyful.",
  }),
  ...group("kid_tone", {
    heartwarming:
      "A small puppy and a kitten snuggled together under a knitted blanket by the fire.",
    funny:
      "A little penguin slipping on the ice with a surprised face, its scarf flying and a toppled pile of snowballs, comic.",
    adventurous:
      "A treasure map, a compass and a lantern on a wooden table, mountains through the window.",
  }),
  // Grandchild branch
  ...group("g_from", {
    both: "A grandmother and grandfather side by side, waving warmly from the doorway of a snowy cottage.",
    grandma:
      "A kind grandmother in a cardigan and glasses, smiling warmly and holding a tray of cookies.",
    grandpa:
      "A kind grandfather in a knitted sweater and glasses, smiling warmly and holding a wrapped present.",
  }),
  // Photo step: "What makes a great photo" examples. Fictional people, phone-photo realism.
  ...photoTip(
    "good",
    "A natural smartphone portrait photo of one friendly woman in her thirties, head and " +
      "shoulders, facing the camera with a relaxed smile, soft daylight from a window, plain " +
      "softly blurred living-room background, sharp focus on the face.",
  ),
  ...photoTip(
    "group",
    "A casual smartphone photo of four friends squeezed together at a dinner table, all smiling, " +
      "faces small and partly overlapping, warm indoor light.",
  ),
  ...photoTip(
    "far",
    "A smartphone holiday photo of a wide beach with one person standing far away near the water, " +
      "the person tiny in the frame, face not visible in detail, lots of sky and sand.",
  ),
  ...photoTip(
    "sunglasses",
    "A smartphone photo of a man in dark sunglasses and a wide-brimmed hat on a sunny street, " +
      "the hat brim shading his face, eyes completely hidden.",
  ),
  ...photoTip(
    "dark",
    "A blurry, underexposed smartphone photo of a person at a dim evening party, motion blur, " +
      "heavy grain, face barely visible in the dark, warm string lights out of focus.",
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
