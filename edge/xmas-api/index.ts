// xmas-api: the app's backend, a Supabase Edge Function on the "fillsign" project.
// Bundled with the shared funnel code by scripts/deploy-edge.sh; never deployed raw.
//
// Anonymous drafts are keyed by a random draft key the browser keeps and sends in
// the x-draft-key header; only its SHA-256 is stored. Every write is validated
// against the funnel graph (src/lib/funnel). Generation is mocked in stage 2
// (XMAS_GENERATION_MODE=mock, the default).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import { models } from "../../src/lib/ai/models";
import type {
  AdjustRequest,
  AnswerRequest,
  CharacterView,
  DraftState,
  EmailRequest,
  GenerationStatus,
  LengthRequest,
  UploadUrlRequest,
} from "../../src/lib/api-types";
import { disposableMatcher, isValidEmail, normalizeEmail } from "../../src/lib/email/disposable";
import {
  choiceValue,
  getAt,
  peopleOf,
  petsOf,
  setAt,
  branchOf,
  MAX_KIDS,
} from "../../src/lib/funnel/answers";
import { AnswerError, applyAnswer, type ScreenInput } from "../../src/lib/funnel/apply";
import { isReachable, resolvePath } from "../../src/lib/funnel/graph";
import type { Answers } from "../../src/lib/funnel/types";
import DISPOSABLE from "./disposable-domains";

const env = (k: string) => Deno.env.get(k) ?? undefined;
const db: SupabaseClient = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const UPLOADS = "xmas-uploads";
const MODE = env("XMAS_GENERATION_MODE") ?? "mock";
const isDisposable = disposableMatcher(DISPOSABLE);
const PREFIX: Record<string, string> = { partner: "p_", child: "c_", grandchild: "g_" };

// ----------------------------------------------------------------------------- http

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-draft-key",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const route = url.pathname.replace(/^.*\/xmas-api/, "") || "/";
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const handler = ROUTES[`${req.method} ${route}`];
    if (!handler) throw new HttpError(404, "not_found", "Unknown endpoint");
    return json(await handler(req, body));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
    if (e instanceof AnswerError) return json({ error: "invalid_answer", message: e.message }, 422);
    console.error(route, e);
    return json({ error: "server_error", message: "Something went wrong. Please try again." }, 500);
  }
});

type Handler = (req: Request, body: any) => Promise<unknown>;

// ----------------------------------------------------------------------------- helpers

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomKey(bytes = 32): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
}

/** Fixed-window counter in xmas_rate_limits. Throws 429 when over the limit. */
async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const now = Date.now();
  const windowStart = new Date(now - (now % (windowSeconds * 1000))).toISOString();
  const { data } = await db
    .from("xmas_rate_limits")
    .select("count")
    .eq("key", key)
    .eq("window_start", windowStart)
    .maybeSingle();
  const count = (data?.count ?? 0) + 1;
  if (count > limit)
    throw new HttpError(
      429,
      "rate_limited",
      "Too many requests. Please wait a little and try again.",
    );
  await db.from("xmas_rate_limits").upsert({ key, window_start: windowStart, count });
}

type Draft = {
  id: string;
  answers: Answers;
  preview_token: string;
  status: string;
  email: string | null;
  generation_started_at: string | null;
};

async function loadDraft(req: Request): Promise<Draft> {
  const key = req.headers.get("x-draft-key");
  if (!key) throw new HttpError(401, "no_draft", "No draft");
  const { data, error } = await db
    .from("xmas_drafts")
    .select("id, answers, preview_token, status, email, generation_started_at")
    .eq("draft_key_hash", await sha256(key))
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(401, "no_draft", "Draft not found");
  return data as Draft;
}

async function stateOf(d: Draft): Promise<DraftState> {
  const photos: Record<string, string> = {};
  const p = (getAt(d.answers, "photos") ?? {}) as Record<string, string | null>;
  const paths = Object.entries(p).filter(([, v]) => typeof v === "string") as [string, string][];
  if (paths.length) {
    const { data } = await db.storage.from(UPLOADS).createSignedUrls(
      paths.map(([, v]) => v),
      3600,
    );
    data?.forEach((s, i) => {
      const person = paths[i]?.[0];
      if (person && s.signedUrl) photos[person] = s.signedUrl;
    });
  }
  return {
    answers: d.answers,
    current: resolvePath(d.answers).current,
    previewToken: d.preview_token,
    status: d.status,
    photos,
  };
}

async function saveAnswers(d: Draft, answers: Answers, extra: Record<string, unknown> = {}) {
  const current = resolvePath(answers).current;
  const branch = branchOf(answers);
  const { error } = await db
    .from("xmas_drafts")
    .update({ answers, current_node: current ?? "done", branch, ...extra })
    .eq("id", d.id);
  if (error) throw error;
  d.answers = answers;
  Object.assign(d, extra);
}

/** Does this storage path belong to the draft and exist? */
async function ownPhoto(
  draftId: string,
  path: string,
): Promise<{ size: number; mimetype: string } | null> {
  if (!path.startsWith(`${draftId}/`) || path.includes("..")) return null;
  const dir = path.slice(0, path.lastIndexOf("/"));
  const file = path.slice(path.lastIndexOf("/") + 1);
  const { data } = await db.storage.from(UPLOADS).list(dir, { search: file, limit: 1 });
  const hit = data?.find((o) => o.name === file);
  if (!hit) return null;
  const meta = (hit.metadata ?? {}) as { size?: number; mimetype?: string };
  return { size: meta.size ?? 0, mimetype: meta.mimetype ?? "image/jpeg" };
}

/** Free-text pieces of an input, for moderation. */
function textsOf(input: ScreenInput): string[] {
  if (input.kind === "select" && input.value === "custom" && input.text) return [input.text];
  if (input.kind === "text") return [input.text];
  if (input.kind === "fields") return Object.values(input.values);
  return [];
}

/** OpenAI moderation on user text. Fails open (logged) if the API is unreachable. */
async function moderate(texts: string[]) {
  const input = texts.map((t) => t.trim()).filter(Boolean);
  const key = env("OPENAI_API_KEY");
  if (!input.length || !key) return;
  try {
    const res = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: models(env).moderation, input }),
    });
    if (!res.ok) throw new Error(`moderation ${res.status}`);
    const out = (await res.json()) as { results: { flagged: boolean }[] };
    if (out.results.some((r) => r.flagged)) {
      throw new HttpError(
        422,
        "moderation",
        "Some of that text can't go into a family movie. Please rephrase it.",
      );
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.warn("moderation unavailable", e);
  }
}

const tailId = (answers: Answers, t: string) => `${PREFIX[branchOf(answers) ?? "partner"]}${t}`;

// ----------------------------------------------------------------------------- mock generation
// Deterministic timeline from each job's started_at, so progress is real job state
// that the UI reads, without calling any model.

const STORY_S = 5;
const CHAR_S = 8;
const POSTER_S = 9;

function displayName(answers: Answers, person: string): string {
  const n = (k: string) => {
    const v = getAt(answers, `names.${k}`);
    return typeof v === "string" && v ? v : undefined;
  };
  if (person.startsWith("kid_")) return n(`kids.${person.slice(4)}`) ?? "Child";
  const fallback: Record<string, string> = {
    partner: "Partner",
    me: "You",
    child: "Child",
    grandma: "Grandma",
    grandpa: "Grandpa",
    dog: "Dog",
    cat: "Cat",
  };
  return n(person) ?? fallback[person] ?? person;
}

function castOf(answers: Answers): { person: string; kind: "human" | "dog" | "cat" }[] {
  return [
    ...peopleOf(answers).map((person) => ({ person, kind: "human" as const })),
    ...petsOf(answers).map((p) => ({ person: p, kind: p })),
  ];
}

function posterTitle(answers: Answers): string {
  const b = branchOf(answers);
  const name = (p: string) => displayName(answers, p);
  if (b === "partner") return `${name("partner")} & ${name("me")}`;
  if (b === "grandchild") {
    const from = choiceValue(answers, "from");
    return `${name("child")} & ${from === "grandpa" ? name("grandpa") : name("grandma")}`;
  }
  return `${name("child")}'s Christmas`;
}

const progressAt = (startedAt: string | null, seconds: number) => {
  if (!startedAt) return 0;
  const elapsed = (Date.now() - new Date(startedAt).getTime()) / 1000;
  return Math.max(0, Math.min(100, Math.round((elapsed / seconds) * 100)));
};

async function startGeneration(d: Draft) {
  if (MODE !== "mock") throw new HttpError(501, "not_ready", "Real generation arrives in stage 3");
  const done = (await stateOf(d)).current;
  if (done !== tailId(d.answers, "gen_characters") && !d.generation_started_at) {
    throw new HttpError(409, "not_ready", "Finish the questions first");
  }
  if (d.generation_started_at) return;
  await rateLimit(`gen:draft:${d.id}`, 3, 86400);
  const t0 = Date.now();
  const at = (s: number) => new Date(t0 + s * 1000).toISOString();
  const cast = castOf(d.answers);
  await db.from("xmas_characters").upsert(
    cast.map((c, i) => ({
      draft_id: d.id,
      person_key: c.person,
      kind: c.kind,
      display_name: displayName(d.answers, c.person),
      sort_order: i,
      source: getAt(d.answers, `photos.${c.person}`) ? "photo" : "description",
      status: "running",
    })),
    { onConflict: "draft_id,person_key", ignoreDuplicates: true },
  );
  await db
    .from("xmas_jobs")
    .upsert(
      [
        { draft_id: d.id, step: "story", subject: "", status: "running", started_at: at(0) },
        ...cast.map((c, i) => ({
          draft_id: d.id,
          step: "characters",
          subject: c.person,
          status: "running",
          started_at: at(STORY_S + i * CHAR_S),
        })),
      ],
      { onConflict: "draft_id,step,subject", ignoreDuplicates: true },
    );
  const now = new Date(t0).toISOString();
  await db
    .from("xmas_drafts")
    .update({ generation_started_at: now, status: "generating" })
    .eq("id", d.id);
  d.generation_started_at = now;
}

async function startPoster(d: Draft) {
  if (!d.generation_started_at) throw new HttpError(409, "not_ready", "Characters first");
  await db
    .from("xmas_posters")
    .upsert(
      {
        draft_id: d.id,
        title: posterTitle(d.answers),
        tagline: "Based on a true story",
        status: "running",
      },
      { onConflict: "draft_id", ignoreDuplicates: true },
    );
  // The poster starts once the last character is drawn.
  const { data: jobs } = await db
    .from("xmas_jobs")
    .select("started_at")
    .eq("draft_id", d.id)
    .eq("step", "characters");
  const lastStart = Math.max(
    ...(jobs ?? []).map((j) => new Date(j.started_at).getTime()),
    Date.now() - CHAR_S * 1000,
  );
  const start = new Date(Math.max(Date.now(), lastStart + CHAR_S * 1000)).toISOString();
  await db
    .from("xmas_jobs")
    .upsert(
      { draft_id: d.id, step: "poster", subject: "", status: "running", started_at: start },
      { onConflict: "draft_id,step,subject", ignoreDuplicates: true },
    );
}

async function generationStatus(d: Draft): Promise<GenerationStatus> {
  const [{ data: jobs }, { data: chars }, { data: poster }] = await Promise.all([
    db
      .from("xmas_jobs")
      .select("id, step, subject, status, started_at, progress")
      .eq("draft_id", d.id),
    db
      .from("xmas_characters")
      .select(
        "person_key, kind, display_name, sort_order, status, image_path, redraws_used, refusal_reason, progress",
      )
      .eq("draft_id", d.id)
      .order("sort_order"),
    db
      .from("xmas_posters")
      .select("title, tagline, status, image_path, progress")
      .eq("draft_id", d.id)
      .maybeSingle(),
  ]);
  const job = (step: string, subject = "") =>
    jobs?.find((j) => j.step === step && j.subject === subject);

  // Advance mock jobs and persist, so job state stays the single source of truth.
  const updates: PromiseLike<unknown>[] = [];
  const tick = (
    j: { id: string; status: string; started_at: string; progress: number } | undefined,
    seconds: number,
  ) => {
    if (!j) return { progress: 0, status: "queued" as const };
    const progress = progressAt(j.started_at, seconds);
    const status = progress >= 100 ? "succeeded" : progress > 0 ? "running" : "queued";
    if (progress !== j.progress || status !== j.status) {
      updates.push(
        db
          .from("xmas_jobs")
          .update({
            progress,
            status,
            ...(status === "succeeded" ? { finished_at: new Date().toISOString() } : {}),
          })
          .eq("id", j.id),
      );
    }
    return { progress, status: status as "queued" | "running" | "succeeded" };
  };

  const story = tick(job("story"), STORY_S);
  const characters: CharacterView[] = (chars ?? []).map((c) => {
    const t = tick(job("characters", c.person_key), CHAR_S);
    if (t.progress !== c.progress) {
      updates.push(
        db
          .from("xmas_characters")
          .update({
            progress: t.progress,
            status: t.status,
            ...(t.status === "succeeded" ? { image_path: `mock:${c.kind}` } : {}),
          })
          .eq("draft_id", d.id)
          .eq("person_key", c.person_key),
      );
    }
    return {
      personKey: c.person_key,
      name: c.display_name,
      kind: c.kind,
      progress: t.progress,
      status: t.status,
      image: t.status === "succeeded" ? `mock:${c.kind}` : null,
      canRedraw: (c.redraws_used ?? 0) < 1,
      notice: c.refusal_reason,
    };
  });
  let posterView: GenerationStatus["poster"] = null;
  if (poster) {
    const t = tick(job("poster"), POSTER_S);
    if (t.progress !== poster.progress) {
      updates.push(
        db
          .from("xmas_posters")
          .update({
            progress: t.progress,
            status: t.status,
            ...(t.status === "succeeded" ? { image_path: "mock:poster" } : {}),
          })
          .eq("draft_id", d.id),
      );
    }
    posterView = {
      title: poster.title,
      tagline: poster.tagline,
      progress: t.progress,
      status: t.status,
      image: t.status === "succeeded" ? "mock:poster" : null,
    };
  }
  await Promise.all(updates);
  return { story, characters, poster: posterView };
}

// ----------------------------------------------------------------------------- routes

const PERSON_RE = new RegExp(
  `^(partner|me|child|grandma|grandpa|dog|cat|kid_[0-${MAX_KIDS - 1}])$`,
);
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

const ROUTES: Record<string, Handler> = {
  /** Resume the draft named by x-draft-key, or start a new one. */
  "POST /draft": async (req) => {
    if (req.headers.get("x-draft-key")) {
      try {
        return await stateOf(await loadDraft(req));
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
      }
    }
    const ipHash = await sha256(`xmas:${clientIp(req)}`);
    await rateLimit(`draft:ip:${ipHash}`, 30, 3600);
    const draftKey = randomKey();
    const { data, error } = await db
      .from("xmas_drafts")
      .insert({ draft_key_hash: await sha256(draftKey), ip_hash: ipHash })
      .select("id, answers, preview_token, status, email, generation_started_at")
      .single();
    if (error) throw error;
    return { ...(await stateOf(data as Draft)), draftKey };
  },

  "POST /answer": async (req, body: AnswerRequest) => {
    const d = await loadDraft(req);
    if (typeof body?.node !== "string" || !body.input)
      throw new HttpError(400, "bad_request", "node and input required");
    await moderate(textsOf(body.input));
    const owned = new Map<string, { size: number; mimetype: string }>();
    if (body.input.kind === "photos") {
      for (const p of Object.values(body.input.photos)) {
        if (typeof p !== "string") continue;
        const meta = await ownPhoto(d.id, p);
        if (meta) owned.set(p, meta);
      }
    }
    const next = applyAnswer(d.answers, body.node, body.input, (p) => owned.has(p));
    if (owned.size) {
      await db.from("xmas_uploads").upsert(
        [...owned].map(([path, m]) => ({
          draft_id: d.id,
          person_key: path.split("/")[1] ?? "",
          purpose: "source",
          storage_path: path,
          content_type: m.mimetype,
          bytes: m.size,
        })),
        { onConflict: "storage_path", ignoreDuplicates: true },
      );
    }
    await saveAnswers(d, next);
    return stateOf(d);
  },

  /** Signed upload URL for one photo; the browser PUTs the file straight to storage. */
  "POST /upload-url": async (req, body: UploadUrlRequest) => {
    const d = await loadDraft(req);
    if (!PERSON_RE.test(body?.person ?? ""))
      throw new HttpError(400, "bad_request", "Unknown person");
    const ext = IMAGE_TYPES[body.contentType];
    if (!ext)
      throw new HttpError(400, "bad_type", "Please choose a JPEG, PNG, WebP or HEIC photo.");
    await rateLimit(`upload:draft:${d.id}`, 40, 86400);
    const path = `${d.id}/${body.person}/${body.purpose === "adjust" ? "adjust-" : ""}${crypto.randomUUID()}.${ext}`;
    const { data, error } = await db.storage.from(UPLOADS).createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("no upload url");
    return { path, signedUrl: data.signedUrl };
  },

  "POST /generate/start": async (req) => {
    const d = await loadDraft(req);
    await startGeneration(d);
    return generationStatus(d);
  },

  "POST /generate/poster": async (req) => {
    const d = await loadDraft(req);
    await startPoster(d);
    return generationStatus(d);
  },

  "GET /generate/status": async (req) => generationStatus(await loadDraft(req)),

  /** Redraw one character from up to 3 extra photos, once. The photos are deleted right after. */
  "POST /adjust": async (req, body: AdjustRequest) => {
    const d = await loadDraft(req);
    const paths = Array.isArray(body?.paths) ? body.paths.slice(0, 3) : [];
    if (!paths.length) throw new HttpError(400, "bad_request", "Add at least one photo");
    const { data: c } = await db
      .from("xmas_characters")
      .select("redraws_used")
      .eq("draft_id", d.id)
      .eq("person_key", body.person)
      .maybeSingle();
    if (!c) throw new HttpError(404, "not_found", "Unknown character");
    if (c.redraws_used >= 1)
      throw new HttpError(409, "redraw_used", "This character has already been redrawn once.");
    const metas = await Promise.all(paths.map((p) => ownPhoto(d.id, p)));
    if (metas.some((m) => !m)) throw new HttpError(400, "photo_missing", "Photo not found");
    await db
      .from("xmas_uploads")
      .insert(
        paths.map((p, i) => ({
          draft_id: d.id,
          person_key: body.person,
          purpose: "adjust",
          storage_path: p,
          content_type: metas[i]!.mimetype,
          bytes: metas[i]!.size,
        })),
      );
    // Mock redraw: restart this character's job now. (Stage 3: redraw with the photos, then delete.)
    await db
      .from("xmas_characters")
      .update({ redraws_used: 1, status: "running", progress: 0, image_path: null })
      .eq("draft_id", d.id)
      .eq("person_key", body.person);
    await db
      .from("xmas_jobs")
      .update({
        status: "running",
        progress: 0,
        started_at: new Date().toISOString(),
        finished_at: null,
      })
      .eq("draft_id", d.id)
      .eq("step", "characters")
      .eq("subject", body.person);
    // Adjust photos are never kept.
    await db.storage.from(UPLOADS).remove(paths);
    await db
      .from("xmas_uploads")
      .update({ deleted_at: new Date().toISOString() })
      .in("storage_path", paths);
    return generationStatus(d);
  },

  "POST /email": async (req, body: EmailRequest) => {
    const d = await loadDraft(req);
    if (!isReachable(tailId(d.answers, "email"), d.answers))
      throw new HttpError(409, "not_ready", "Not there yet");
    const email = normalizeEmail(String(body?.email ?? ""));
    if (!isValidEmail(email)) return { ok: false, reason: "invalid" };
    if (isDisposable(email) && !body.override) return { ok: false, reason: "disposable" };
    await saveAnswers(d, setAt(d.answers, "email", email), {
      email,
      email_disposable_override: !!body.override && isDisposable(email),
    });
    return { ok: true, state: await stateOf(d) };
  },

  "POST /length": async (req, body: LengthRequest) => {
    const d = await loadDraft(req);
    if (!["90s", "120s", "180s"].includes(body?.length))
      throw new HttpError(400, "bad_request", "Unknown length");
    if (!isReachable(tailId(d.answers, "length"), d.answers))
      throw new HttpError(409, "not_ready", "Not there yet");
    await saveAnswers(d, setAt(d.answers, "length", body.length), {
      length: body.length,
      status: "preview",
    });
    return stateOf(d);
  },
};
