// Live smoke test of generation against the deployed xmas-api (real OpenAI calls, costs money).
//
//   bun scripts/smoke-generation.ts [partner|child] [--photo person=path.jpg ...] [--redraw person=path.jpg]
//
// Creates a fresh draft, answers the fixture, uploads any test photos, starts generation,
// approves the characters, draws the poster, optionally redraws one character, and saves
// every image to scratch/smoke/<draftId>/. Prints timings; the cost report is in xmas_costs.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { FIXTURES } from "../fixtures/answers";
import type { GenerationStatus } from "../src/lib/api-types";
import { API_URL, SUPABASE_PUBLISHABLE_KEY } from "../src/lib/config";

const args = process.argv.slice(2);
const which = (args.find((a) => !a.startsWith("--") && !a.includes("=")) ??
  "partner") as keyof typeof FIXTURES;
const pairs = (flag: string) =>
  args.flatMap((a, i) => (args[i - 1] === flag ? [a.split("=") as [string, string]] : []));
const photos = Object.fromEntries(pairs("--photo"));
const redraw = pairs("--redraw")[0];

let key = "";
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      "content-type": "application/json",
      ...(key ? { "x-draft-key": key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} ${res.status}: ${JSON.stringify(j)}`);
  return j as T;
}

async function upload(person: string, file: string, purpose: "source" | "adjust") {
  const type = file.endsWith(".png")
    ? "image/png"
    : file.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
  const { path, signedUrl } = await call<{ path: string; signedUrl: string }>(
    "POST",
    "/upload-url",
    {
      person,
      contentType: type,
      purpose,
    },
  );
  const res = await fetch(signedUrl, {
    method: "PUT",
    headers: { "content-type": type },
    body: readFileSync(file),
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
  return path;
}

const t0 = Date.now();
const since = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;

async function until(label: string, done: (s: GenerationStatus) => boolean, maxS = 400) {
  let last = "";
  for (let i = 0; i < maxS / 2; i++) {
    const s = await call<GenerationStatus>("GET", "/generate/status");
    const line = [
      `story ${s.story.status} ${s.story.progress}`,
      ...s.characters.map((c) => `${c.name} ${c.status} ${c.progress}`),
      s.poster ? `poster ${s.poster.status} ${s.poster.progress}` : "",
    ].join(" | ");
    if (line !== last) console.log(`  [${since()}] ${line}`);
    last = line;
    if (done(s)) return s;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`timed out waiting for ${label}`);
}

const terminal = (st: string) => st === "succeeded" || st === "failed";

const init = await call<{ draftKey: string }>("POST", "/draft", {});
key = init.draftKey;
for (const [node, input] of FIXTURES[which]) {
  let inp = input;
  if (input.kind === "photos") {
    const p: Record<string, string | null> = {};
    for (const [person, v] of Object.entries(input.photos))
      p[person] = photos[person] ? await upload(person, photos[person]!, "source") : v;
    inp = { ...input, photos: p };
  }
  try {
    await call("POST", "/answer", { node, input: inp });
  } catch (e) {
    // Appearance screens disappear for people who got a photo.
    if (!String(e).includes("not_reachable") && !String(e).includes("422")) throw e;
  }
}
const draft = await call<{ previewToken: string; current: string }>("POST", "/draft", {});
console.log(`draft ready (${draft.current}) [${since()}]`);

await call("POST", "/generate/start", {});
let s = await until(
  "characters",
  (x) => terminal(x.story.status) && x.characters.every((c) => terminal(c.status)),
);
const prefix = { partner: "p_", child: "c_", family: "p_" }[which];
await call("POST", "/answer", { node: `${prefix}gen_characters`, input: { kind: "done" } });
if (redraw) {
  const [person, file] = redraw;
  const path = await upload(person!, file!, "adjust");
  await call("POST", "/adjust", { person, paths: [path] });
  s = await until("redraw", (x) => x.characters.every((c) => terminal(c.status)));
}
await call("POST", "/generate/poster", {});
s = await until("poster", (x) => !!x.poster && terminal(x.poster.status));

const dir = `scratch/smoke/${which}-${Date.now()}`;
mkdirSync(dir, { recursive: true });
for (const img of [
  ...s.characters.map((c) => ({ name: c.personKey, url: c.image, notice: c.notice })),
  { name: "poster", url: s.poster?.image, notice: null },
]) {
  if (!img.url) {
    console.log(`  ${img.name}: no image`);
    continue;
  }
  writeFileSync(
    `${dir}/${img.name}.webp`,
    new Uint8Array(await (await fetch(img.url)).arrayBuffer()),
  );
  console.log(`  ${img.name}: saved${img.notice ? ` (notice: ${img.notice})` : ""}`);
}
console.log(
  `done in ${since()}; images in ${dir}; poster "${s.poster?.title}" / "${s.poster?.tagline}"`,
);
console.log(`draft key hash lookup: select id from xmas_drafts order by created_at desc limit 1`);
