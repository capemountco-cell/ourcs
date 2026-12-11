// Post-purchase pipeline: script → review (with revisions) → keyframes, animation,
// narration, music, song, bedtime story → render (worker) → delivery.
//
// Same model as the pre-purchase jobs: rows in xmas_jobs (with order_id), claimed with a
// conditional update and run in EdgeRuntime.waitUntil. Replicate steps only start a
// prediction; its webhook (or the next pump, polling) finishes them. pg_cron calls /tick
// every minute, so orders move on with nobody watching. The final render is done by the
// worker (worker/render.ts), which claims the assemble job over HTTP.

import { castOf, characterBrief, displayName } from "../../src/lib/ai/brief";
import { costOf, models, replicateCost, TTS_USD_PER_MINUTE } from "../../src/lib/ai/models";
import {
  BEDTIME_SCHEMA,
  castInShot,
  bedtimePrompt,
  creditsOf,
  directorPrompt,
  keyframePrompt,
  motionPrompt,
  musicPrompt,
  NARRATOR_STYLE,
  NARRATOR_VOICE,
  NEGATIVE_MOTION,
  normalizeScript,
  revisionPrompt,
  scoreSections,
  type Script,
  type ScriptShot,
  scriptPrompt,
  MAX_SHOT,
  MIN_SHOT,
  SHOT_SECONDS,
  SONG_SCHEMA,
  songPrompt,
  type StoryChapter,
} from "../../src/lib/ai/production";
import type { OrderStatus } from "../../src/lib/api-types";
import { choiceValue } from "../../src/lib/funnel/answers";
import type { Answers } from "../../src/lib/funnel/types";
import type { Length } from "../../src/lib/pricing";
import { db, env, HttpError, MEDIA } from "./db";
import {
  editImage,
  generateImage,
  Refusal,
  speech,
  structured,
  Transient,
  type Call,
} from "./openai";
import {
  createPrediction,
  getPrediction,
  outputUrl,
  type Prediction,
  Throttled,
} from "./replicate";
import { sweep } from "./retention";

type Step =
  | "script"
  | "keyframes"
  | "animate"
  | "narration"
  | "music"
  | "song"
  | "bedtime_story"
  | "assemble";

export type OrderJob = {
  id: string;
  draft_id: string;
  order_id: string;
  step: Step;
  subject: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  run_id: string | null;
  external_id: string | null;
  output: Record<string, unknown> | null;
  started_at: string | null;
  updated_at: string;
  error: string | null;
};

export type OrderRow = {
  id: string;
  draft_id: string;
  order_token: string;
  share_token: string;
  status: OrderStatus;
  length: Length;
  addons: string[];
  letter_text: string | null;
  revision_rounds: number;
  script_approved_at: string | null;
  comped: boolean;
};

const JOB_COLS =
  "id, draft_id, order_id, step, subject, status, attempts, run_id, external_id, output, started_at, updated_at, error";
const ORDER_COLS =
  "id, draft_id, order_token, share_token, status, length, addons, letter_text, revision_rounds, script_approved_at, comped";

const MAX_ATTEMPTS = 3;
const STALE_MS = 5 * 60_000; // a sync job quiet this long died with its isolate
const PREDICTION_POLL_MS = 60_000; // check a running prediction ourselves after this
const PREDICTION_STALE_MS = 30 * 60_000;
const MAX_PARALLEL_IMAGES = 4;
export const MAX_REVISIONS = 2;
const REPLICATE_STEPS: Step[] = ["animate", "music", "song"];

const M = () => models(env);
const terminal = (s: string) => s === "succeeded" || s === "failed" || s === "cancelled";
const now = () => new Date().toISOString();

// ----------------------------------------------------------------------------- loading

export async function loadOrder(id: string): Promise<OrderRow> {
  const { data, error } = await db.from("xmas_orders").select(ORDER_COLS).eq("id", id).single();
  if (error) throw error;
  return data as OrderRow;
}

export async function orderJobs(orderId: string): Promise<OrderJob[]> {
  const { data, error } = await db.from("xmas_jobs").select(JOB_COLS).eq("order_id", orderId);
  if (error) throw error;
  return (data ?? []) as OrderJob[];
}

async function answersOf(draftId: string): Promise<Answers> {
  const { data, error } = await db.from("xmas_drafts").select("answers").eq("id", draftId).single();
  if (error) throw error;
  return data.answers as Answers;
}

type ScriptRow = {
  id: string;
  version: number;
  chapters: { title: string }[];
  change_requests: Record<string, string> | null;
  approved_at: string | null;
};
type ShotRow = {
  id: string;
  idx: number;
  chapter: number;
  duration_s: number;
  characters: string[];
  setting: string;
  camera: string;
  action: string;
  narration: string;
  lighting: string;
  performance: string;
  energy: number;
  keyframe_path: string | null;
  clip_path: string | null;
  narration_path: string | null;
};
const SHOT_COLS =
  "id, idx, chapter, duration_s, characters, setting, camera, lighting, action, performance, narration, energy, keyframe_path, clip_path, narration_path";

/** Whole seconds the animation model is asked for. */
const clipSeconds = (sh: { duration_s: number | string }) =>
  Math.min(MAX_SHOT, Math.max(MIN_SHOT, Math.round(Number(sh.duration_s) || SHOT_SECONDS)));

export async function latestScript(orderId: string): Promise<ScriptRow | null> {
  const { data } = await db
    .from("xmas_scripts")
    .select("id, version, chapters, change_requests, approved_at")
    .eq("order_id", orderId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ScriptRow | null) ?? null;
}

export async function shotsOf(scriptId: string): Promise<ShotRow[]> {
  const { data, error } = await db
    .from("xmas_shots")
    .select(SHOT_COLS)
    .eq("script_id", scriptId)
    .order("idx");
  if (error) throw error;
  return (data ?? []) as ShotRow[];
}

async function scriptByVersion(orderId: string, version: number): Promise<ScriptRow | null> {
  const { data } = await db
    .from("xmas_scripts")
    .select("id, version, chapters, change_requests, approved_at")
    .eq("order_id", orderId)
    .eq("version", version)
    .maybeSingle();
  return (data as ScriptRow | null) ?? null;
}

// ----------------------------------------------------------------------------- costs + storage

async function cost(
  job: OrderJob,
  provider: string,
  model: string,
  units: number,
  unit: string,
  usd: number,
) {
  await db.from("xmas_costs").insert({
    draft_id: job.draft_id,
    order_id: job.order_id,
    job_id: job.id,
    provider,
    model,
    units: Number(units.toFixed(3)),
    unit,
    usd: Number(usd.toFixed(4)),
  });
}

async function openaiCost(job: OrderJob, call: Call<unknown>) {
  const usd = costOf(call.model, call.usage);
  const units = (call.usage?.input_tokens ?? 0) + (call.usage?.output_tokens ?? 0);
  await cost(job, "openai", call.model, units, "tokens", usd);
}

async function save(path: string, bytes: Uint8Array | Blob, contentType: string) {
  const { error } = await db.storage.from(MEDIA).upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`upload ${path}: ${error.message}`);
}

async function download(path: string): Promise<Blob> {
  const { data, error } = await db.storage.from(MEDIA).download(path);
  if (error || !data) throw new Error(`download ${path}: ${error?.message ?? "missing"}`);
  return data;
}

export async function signed(path: string | null | undefined, seconds = 3600) {
  if (!path) return null;
  const { data } = await db.storage.from(MEDIA).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

const base = (o: { id: string }) => `orders/${o.id}`;

// ----------------------------------------------------------------------------- scheduling

async function addJobs(order: OrderRow, rows: { step: Step; subject: string }[]) {
  if (!rows.length) return;
  const { error } = await db.from("xmas_jobs").upsert(
    rows.map((r) => ({
      draft_id: order.draft_id,
      order_id: order.id,
      step: r.step,
      subject: r.subject,
    })),
    { onConflict: "draft_id,step,subject", ignoreDuplicates: true },
  );
  if (error) throw error;
}

/** Reset one job to queued (admin rerun, revision). */
export async function resetJob(jobId: string) {
  await db
    .from("xmas_jobs")
    .update({
      status: "queued",
      attempts: 0,
      progress: 0,
      error: null,
      run_id: null,
      external_id: null,
      started_at: null,
      finished_at: null,
    })
    .eq("id", jobId);
}

/** Called once payment is confirmed (or for a comped order). Idempotent. */
export async function startOrder(orderId: string) {
  const order = await loadOrder(orderId);
  if (order.status !== "paid") return;
  await addJobs(order, [{ step: "script", subject: "v1" }]);
  await db
    .from("xmas_orders")
    .update({ status: "writing_script" })
    .eq("id", order.id)
    .eq("status", "paid");
  await pumpOrder(order.id);
}

/**
 * Admin: make a finished order's movie again from a fresh script (new pipeline, same
 * characters and answers). The order goes back to script review; the files are replaced
 * when the new render is delivered.
 */
export async function remakeOrder(orderId: string) {
  const order = await loadOrder(orderId);
  if (!["delivered", "review_script"].includes(order.status))
    throw new HttpError(409, "busy", `Order is ${order.status}.`);
  const script = await latestScript(order.id);
  const version = (script?.version ?? 0) + 1;
  // Clear the old production jobs (costs keep their rows); script jobs stay as history.
  await db.from("xmas_jobs").delete().eq("order_id", order.id).neq("step", "script");
  await db
    .from("xmas_orders")
    .update({ status: "writing_script", script_approved_at: null, delivered_at: null })
    .eq("id", order.id);
  await addJobs(order, [{ step: "script", subject: `v${version}` }]);
  EdgeRuntime.waitUntil(pumpOrder(order.id));
  return { orderId: order.id, version };
}

/** Customer asks for changes. Max two rounds; a new script version is written. */
export async function requestRevision(order: OrderRow, requests: Record<string, string>) {
  if (order.status !== "review_script")
    throw new HttpError(409, "not_reviewing", "The script isn't waiting for review.");
  if (order.revision_rounds >= MAX_REVISIONS)
    throw new HttpError(409, "no_revisions", "You've used both rounds of changes.");
  const clean = Object.fromEntries(
    Object.entries(requests)
      .filter(([k, v]) => /^[1-5]$/.test(k) && typeof v === "string" && v.trim())
      .map(([k, v]) => [k, v.trim().slice(0, 600)]),
  );
  if (!Object.keys(clean).length)
    throw new HttpError(400, "bad_request", "Tell us what to change in at least one chapter.");
  const script = await latestScript(order.id);
  if (!script) throw new HttpError(409, "no_script", "No script yet.");
  await db.from("xmas_scripts").update({ change_requests: clean }).eq("id", script.id);
  const { data } = await db
    .from("xmas_orders")
    .update({ revision_rounds: order.revision_rounds + 1, status: "writing_script" })
    .eq("id", order.id)
    .eq("status", "review_script")
    .select("id");
  if (!data?.length)
    throw new HttpError(409, "not_reviewing", "The script isn't waiting for review.");
  await addJobs(order, [{ step: "script", subject: `v${script.version + 1}` }]);
  EdgeRuntime.waitUntil(pumpOrder(order.id)); // answer the buyer at once
}

/** Customer approves the script: everything else gets made. */
export async function approveScript(order: OrderRow, letter: string | null) {
  if (order.status !== "review_script")
    throw new HttpError(409, "not_reviewing", "The script isn't waiting for review.");
  const script = await latestScript(order.id);
  if (!script) throw new HttpError(409, "no_script", "No script yet.");
  const wantsLetter = order.addons.includes("letter");
  if (wantsLetter && !letter?.trim())
    throw new HttpError(400, "letter_required", "Write your letter before approving.");
  const { data } = await db
    .from("xmas_orders")
    .update({
      status: "animating",
      script_approved_at: now(),
      letter_text: wantsLetter ? letter!.trim().slice(0, 1500) : null,
    })
    .eq("id", order.id)
    .eq("status", "review_script")
    .select("id");
  if (!data?.length)
    throw new HttpError(409, "not_reviewing", "The script isn't waiting for review.");
  await db.from("xmas_scripts").update({ approved_at: now() }).eq("id", script.id);
  const shots = await shotsOf(script.id);
  const v = script.version;
  const rows: { step: Step; subject: string }[] = [
    ...shots.map((s) => ({ step: "keyframes" as const, subject: `v${v}:${s.idx}` })),
    ...shots.map((s) => ({ step: "animate" as const, subject: `v${v}:${s.idx}` })),
    ...shots
      .filter((s) => s.narration.trim())
      .map((s) => ({ step: "narration" as const, subject: `v${v}:${s.idx}` })),
    { step: "music", subject: "" },
    { step: "assemble", subject: "" },
  ];
  if (wantsLetter) rows.push({ step: "narration", subject: "letter" });
  if (order.addons.includes("song")) rows.push({ step: "song", subject: "" });
  if (order.addons.includes("bedtime_story")) rows.push({ step: "bedtime_story", subject: "" });
  await addJobs(order, rows);
  EdgeRuntime.waitUntil(pumpOrder(order.id)); // answer the buyer at once
}

// ----------------------------------------------------------------------------- pump

const shotOf = (subject: string) => {
  const m = /^v(\d+):(\d+)$/.exec(subject);
  return m ? { version: Number(m[1]), idx: Number(m[2]) } : null;
};

/** Claim and start every runnable job of an order; poll overdue predictions. */
export async function pumpOrder(orderId: string): Promise<void> {
  const order = await loadOrder(orderId);
  if (order.status === "refunded" || order.status === "pending_payment") return;
  const jobs = await orderJobs(orderId);
  const t = Date.now();
  const age = (j: OrderJob) => t - Date.parse(j.updated_at);
  const isRep = (j: OrderJob) => REPLICATE_STEPS.includes(j.step) && !!j.external_id;
  const stale = (j: OrderJob) =>
    j.status === "running" && age(j) > (isRep(j) ? PREDICTION_STALE_MS : STALE_MS);

  // Running predictions whose webhook is late: ask Replicate.
  for (const j of jobs) {
    if (j.status === "running" && isRep(j) && age(j) > PREDICTION_POLL_MS && !stale(j)) {
      const p = await getPrediction(j.external_id!).catch(() => null);
      if (p && terminal(p.status === "canceled" ? "cancelled" : p.status))
        EdgeRuntime.waitUntil(onPrediction(j.id, p));
      else await db.from("xmas_jobs").update({ progress: 50 }).eq("id", j.id); // touch
    }
  }

  // Keyframe readiness for animate jobs.
  const script = await latestScript(orderId);
  const shots = script ? await shotsOf(script.id) : [];
  const shotByIdx = new Map(shots.map((s) => [s.idx, s]));

  let images = jobs.filter(
    (j) => (j.step === "keyframes" || j.step === "script") && j.status === "running" && !stale(j),
  ).length;
  let videos = jobs.filter(
    (j) => j.step === "animate" && j.status === "running" && !stale(j),
  ).length;

  // Replicate predictions are started a few per pump: a fresh or low-credit account is
  // limited to a handful per minute, and throttled starts just wait for the next pump.
  let starts = 0;
  const throttled = jobs.some(
    (j) =>
      j.status === "queued" &&
      REPLICATE_STEPS.includes(j.step) &&
      j.error?.startsWith("replicate 4"),
  );
  const maxStarts = throttled ? 1 : 6;

  for (const j of jobs) {
    if (j.step === "assemble") continue; // the worker claims it
    if (j.status !== "queued" && !stale(j)) continue;
    if (stale(j) && j.attempts >= MAX_ATTEMPTS) {
      await failJob(j, j.error ?? "Timed out");
      continue;
    }
    if (
      j.step === "keyframes" ||
      j.step === "animate" ||
      (j.step === "narration" && j.subject !== "letter")
    ) {
      const s = shotOf(j.subject);
      if (!s || !script || s.version !== script.version) {
        await failJob(j, "Belongs to an older script version");
        continue;
      }
      if (j.step === "animate" && !shotByIdx.get(s.idx)?.keyframe_path) continue;
    }
    if (j.step === "keyframes" && images >= MAX_PARALLEL_IMAGES) continue;
    if (j.step === "animate" && videos >= M().i2vConcurrency) continue;
    const isPrediction = REPLICATE_STEPS.includes(j.step);
    if (isPrediction && starts >= maxStarts) continue;
    const claimed = await claim(j, stale(j));
    if (!claimed) continue;
    if (isPrediction) starts++;
    if (j.step === "keyframes") images++;
    if (j.step === "animate") videos++;
    EdgeRuntime.waitUntil(runJob(claimed));
  }

  await updateStatus(order, await orderJobs(orderId));
}

async function claim(j: OrderJob, wasStale: boolean): Promise<OrderJob | null> {
  let q = db
    .from("xmas_jobs")
    .update({
      status: "running",
      attempts: j.attempts + 1,
      run_id: crypto.randomUUID(),
      external_id: null,
      started_at: now(),
      progress: 0,
    })
    .eq("id", j.id);
  q = wasStale ? q.eq("status", "running").eq("run_id", j.run_id ?? "") : q.eq("status", "queued");
  const { data } = await q.select(JOB_COLS).maybeSingle();
  return (data as OrderJob | null) ?? null;
}

async function settle(job: OrderJob, patch: Record<string, unknown>) {
  await db
    .from("xmas_jobs")
    .update(patch)
    .eq("id", job.id)
    .eq("run_id", job.run_id ?? "");
}

async function succeed(job: OrderJob, output?: Record<string, unknown>) {
  await settle(job, {
    status: "succeeded",
    progress: 100,
    finished_at: now(),
    error: null,
    ...(output ? { output } : {}),
  });
}

async function failJob(job: OrderJob, msg: string) {
  await db
    .from("xmas_jobs")
    .update({ status: "failed", error: msg.slice(0, 500), finished_at: now() })
    .eq("id", job.id);
  console.error(`order job ${job.step}/${job.subject} failed: ${msg}`);
}

async function retryOrFail(job: OrderJob, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`order job ${job.step}/${job.subject} attempt ${job.attempts}:`, msg);
  // Out of provider credit (Replicate 402/429, OpenAI insufficient_quota): wait, don't fail.
  if (e instanceof Throttled || /insufficient_quota|credit_balance_exhausted/.test(msg)) {
    // Back in the queue with the attempt given back; the next pump tries again.
    await settle(job, {
      status: "queued",
      error: msg.slice(0, 500),
      external_id: null,
      attempts: Math.max(0, job.attempts - 1),
    });
    return;
  }
  if (job.attempts >= MAX_ATTEMPTS || (e instanceof Refusal && job.step !== "keyframes"))
    await settle(job, { status: "failed", error: msg.slice(0, 500), finished_at: now() });
  else await settle(job, { status: "queued", error: msg.slice(0, 500), external_id: null });
}

async function runJob(job: OrderJob) {
  const t0 = Date.now();
  try {
    const order = await loadOrder(job.order_id);
    switch (job.step) {
      case "script":
        await runScript(job, order);
        break;
      case "keyframes":
        await runKeyframe(job, order);
        break;
      case "narration":
        await runNarration(job, order);
        break;
      case "bedtime_story":
        await runBedtime(job, order);
        break;
      case "animate":
      case "music":
      case "song":
        await startPrediction(job, order);
        console.log(`order job ${job.step}/${job.subject} started prediction`);
        return; // finished by onPrediction
      default:
        return;
    }
    await succeed(job);
    console.log(`order job ${job.step}/${job.subject} ok in ${Date.now() - t0}ms`);
    await pumpOrder(job.order_id);
  } catch (e) {
    await retryOrFail(job, e);
  }
}

/** Order status follows the jobs: writing_script ⇄ review_script → animating. */
async function updateStatus(order: OrderRow, jobs: OrderJob[]) {
  if (order.status !== "writing_script") return;
  // The newest script job decides: during a revision the previous version is still
  // finished, but it is not the one the customer is waiting for.
  const scriptJobs = jobs.filter((j) => j.step === "script");
  const newest = Math.max(0, ...scriptJobs.map((j) => Number(j.subject.slice(1)) || 0));
  const scriptJob = scriptJobs.find((j) => j.subject === `v${newest}`);
  if (scriptJob?.status !== "succeeded") return;
  const script = await latestScript(order.id);
  if (!script || script.version !== newest) return;
  const pre = jobs.filter(
    (j) => j.step === "keyframes" && shotOf(j.subject)?.version === script.version,
  );
  if (pre.every((j) => terminal(j.status)))
    await db
      .from("xmas_orders")
      .update({ status: "review_script", script_ready_at: now() })
      .eq("id", order.id)
      .eq("status", "writing_script");
}

// ----------------------------------------------------------------------------- steps

async function storyOf(draftId: string) {
  const { data } = await db
    .from("xmas_stories")
    .select("synopsis, chapters")
    .eq("draft_id", draftId)
    .maybeSingle();
  return data
    ? { synopsis: data.synopsis as string, chapters: data.chapters as StoryChapter[] }
    : null;
}

async function runScript(job: OrderJob, order: OrderRow) {
  const version = Number(job.subject.slice(1));
  const answers = await answersOf(order.draft_id);
  const cast = castOf(answers).map((c) => c.person);
  let prompt;
  let previous: { script: ScriptRow; shots: ShotRow[] } | null = null;
  const prior = version > 1 ? await scriptByVersion(order.id, version - 1) : null;
  // A revision when the customer asked for changes; otherwise (first script, or an admin
  // remake) a fresh script with the director's pass.
  const fresh = !prior || !Object.keys(prior.change_requests ?? {}).length;
  if (fresh) {
    prompt = scriptPrompt({
      answers,
      length: order.length,
      story: await storyOf(order.draft_id),
      letter: order.addons.includes("letter"),
    });
  } else {
    const prev = prior!;
    const prevShots = await shotsOf(prev.id);
    previous = { script: prev, shots: prevShots };
    prompt = revisionPrompt({
      answers,
      length: order.length,
      previous: {
        chapters: prev.chapters,
        shots: prevShots.map((s) => ({
          chapter: s.chapter,
          characters: s.characters,
          setting: s.setting,
          camera: s.camera,
          lighting: s.lighting,
          action: s.action,
          performance: s.performance,
          duration: clipSeconds(s),
          narration: s.narration,
          energy: s.energy,
        })),
      },
      requests: Object.fromEntries(
        Object.entries(prev.change_requests ?? {}).map(([k, v]) => [Number(k), v]),
      ),
    });
  }
  const call = await structured<Script>({
    model: M().text,
    instructions: prompt.instructions,
    input: prompt.input,
    name: "movie_script",
    schema: prompt.schema,
  });
  await openaiCost(job, call);
  let draft = call.value;
  if (fresh) {
    // The director's pass; the writer's draft stands if it fails.
    try {
      const d = directorPrompt({
        answers,
        length: order.length,
        draft: normalizeScript(draft, prompt.seconds, cast),
      });
      const cut = await structured<Script>({
        model: M().text,
        instructions: d.instructions,
        input: d.input,
        name: "movie_script",
        schema: d.schema,
      });
      await openaiCost(job, cut);
      normalizeScript(cut.value, prompt.seconds, cast); // throws if unusable
      draft = cut.value;
    } catch (e) {
      console.warn(`director pass skipped for ${order.id}:`, e);
    }
  }
  const script = normalizeScript(draft, prompt.seconds, cast);

  // Replace any half-written attempt of this version.
  await db.from("xmas_scripts").delete().eq("order_id", order.id).eq("version", version);
  const { data: row, error } = await db
    .from("xmas_scripts")
    .insert({ order_id: order.id, version, chapters: script.chapters })
    .select("id")
    .single();
  if (error) throw error;

  // Keep stills of shots that did not change (same chapter untouched, same moment).
  const changed = new Set(Object.keys(previous?.script.change_requests ?? {}).map(Number));
  const keep = (s: ScriptShot, idx: number) => {
    const old = previous?.shots[idx];
    return old &&
      old.chapter === s.chapter &&
      !changed.has(s.chapter) &&
      old.action === s.action &&
      old.setting === s.setting &&
      old.camera === s.camera
      ? old.keyframe_path
      : null;
  };
  const rows = script.shots.map((s, idx) => ({
    script_id: row.id,
    idx,
    chapter: s.chapter,
    duration_s: s.duration ?? SHOT_SECONDS,
    characters: s.characters,
    setting: s.setting,
    camera: s.camera,
    lighting: s.lighting ?? "",
    action: s.action,
    performance: s.performance ?? "",
    narration: s.narration,
    energy: s.energy ?? 3,
    keyframe_path: keep(s, idx),
  }));
  const { error: e2 } = await db.from("xmas_shots").insert(rows);
  if (e2) throw e2;

  // Stills for the review screen: the first shot of every chapter, unless kept.
  const firsts = [1, 2, 3, 4, 5]
    .map((c) => rows.find((r) => r.chapter === c))
    .filter((r): r is (typeof rows)[number] => !!r && !r.keyframe_path);
  await addJobs(
    order,
    firsts.map((r) => ({ step: "keyframes" as const, subject: `v${version}:${r.idx}` })),
  );
}

async function characterRefs(draftId: string, answers: Answers, keys: string[]) {
  const { data } = await db
    .from("xmas_characters")
    .select("person_key, display_name, image_path")
    .eq("draft_id", draftId)
    .in("person_key", keys.length ? keys : ["-"]);
  const rows = (data ?? []).filter(
    (c) => c.image_path && !String(c.image_path).startsWith("mock:"),
  );
  const ordered = keys
    .map((k) => rows.find((r) => r.person_key === k))
    .filter((r): r is NonNullable<typeof r> => !!r);
  return {
    refs: ordered.map((r) => ({
      key: r.person_key as string,
      name: r.display_name as string,
      role: characterBrief(answers, r.person_key as string).split(";")[0]!,
    })),
    paths: ordered.map((r) => r.image_path as string),
  };
}

async function runKeyframe(job: OrderJob, order: OrderRow) {
  const s = shotOf(job.subject)!;
  const script = await scriptByVersion(order.id, s.version);
  if (!script) throw new Error("script missing");
  const { data: shot } = await db
    .from("xmas_shots")
    .select(SHOT_COLS)
    .eq("script_id", script.id)
    .eq("idx", s.idx)
    .single();
  const sh = shot as ShotRow;
  if (sh.keyframe_path) return; // kept from an earlier version or done before a restart
  const answers = await answersOf(order.draft_id);
  const cast = castOf(answers).map((c) => ({
    key: c.person,
    name: displayName(answers, c.person),
  }));
  const { refs, paths } = await characterRefs(order.draft_id, answers, castInShot(sh, cast));
  const m = M();
  const prompt = keyframePrompt(sh, refs);
  let call: Call<Uint8Array>;
  try {
    call = paths.length
      ? await editImage({
          model: m.image,
          quality: m.keyframeQuality,
          size: m.keyframeSize,
          prompt,
          images: await Promise.all(paths.map(download)),
        })
      : await generateImage({
          model: m.image,
          quality: m.keyframeQuality,
          size: m.keyframeSize,
          prompt,
        });
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    // Rare: draw the moment from descriptions only.
    const described = refs.map((r) => `${r.name}, ${r.role}`).join("; ");
    call = await generateImage({
      model: m.image,
      quality: m.keyframeQuality,
      size: m.keyframeSize,
      prompt: `${keyframePrompt({ ...sh }, [])} Characters: ${described}.`,
    });
  }
  await openaiCost(job, call);
  const path = `${base(order)}/v${s.version}/kf-${s.idx}.webp`;
  await save(path, call.value, "image/webp");
  await db.from("xmas_shots").update({ keyframe_path: path }).eq("id", sh.id);
}

async function tts(job: OrderJob, text: string, path: string) {
  const call = await speech({
    model: M().tts,
    voice: NARRATOR_VOICE,
    instructions: NARRATOR_STYLE,
    input: text,
  });
  await save(path, call.value, "audio/mpeg");
  const minutes = text.split(/\s+/).length / 150;
  await cost(job, "openai", call.model, text.length, "characters", minutes * TTS_USD_PER_MINUTE);
}

async function runNarration(job: OrderJob, order: OrderRow) {
  if (job.subject === "letter") {
    if (!order.letter_text) return;
    const path = `${base(order)}/letter.mp3`;
    await tts(job, order.letter_text, path);
    await asset(order, "letter_audio", path);
    return;
  }
  const s = shotOf(job.subject)!;
  const script = await scriptByVersion(order.id, s.version);
  const { data } = await db
    .from("xmas_shots")
    .select("id, narration")
    .eq("script_id", script!.id)
    .eq("idx", s.idx)
    .single();
  const line = String(data!.narration ?? "").trim();
  if (!line) return; // the music carries this shot
  const path = `${base(order)}/v${s.version}/narr-${s.idx}.mp3`;
  await tts(job, line, path);
  await db.from("xmas_shots").update({ narration_path: path }).eq("id", data!.id);
}

async function runBedtime(job: OrderJob, order: OrderRow) {
  const answers = await answersOf(order.draft_id);
  const story = await storyOf(order.draft_id);
  const p = bedtimePrompt(answers, story?.synopsis ?? null);
  const call = await structured<{ title: string; story: string }>({
    model: M().text,
    instructions: p.instructions,
    input: p.input,
    name: "bedtime_story",
    schema: BEDTIME_SCHEMA,
  });
  await openaiCost(job, call);
  // The speech endpoint takes up to 4096 characters: read it in paragraph-sized parts.
  const text = `${call.value.title}.\n\n${call.value.story}`;
  const parts: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const last = parts[parts.length - 1];
    if (last && last.length + para.length < 3500) parts[parts.length - 1] = `${last}\n\n${para}`;
    else parts.push(para);
  }
  const paths: string[] = [];
  for (const [i, part] of parts.entries()) {
    const path = `${base(order)}/bedtime-${i}.mp3`;
    await tts(job, part, path);
    paths.push(path);
  }
  await settle(job, { output: { title: call.value.title, text: call.value.story, parts: paths } });
}

// ----------------------------------------------------------------------------- replicate

async function hmac(text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env("XMAS_INTERNAL_KEY") ?? ""),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function webhookSigOk(jobId: string, sig: string | null) {
  return !!sig && !!env("XMAS_INTERNAL_KEY") && sig === (await hmac(`replicate:${jobId}`));
}

async function webhookUrl(jobId: string) {
  const fn = `${env("SUPABASE_URL")}/functions/v1/xmas-api`;
  return `${fn}/replicate/webhook?job=${jobId}&sig=${await hmac(`replicate:${jobId}`)}`;
}

async function startPrediction(job: OrderJob, order: OrderRow) {
  const m = M();
  let model: string;
  let input: Record<string, unknown>;
  let output: Record<string, unknown> = {};
  if (job.step === "animate") {
    const s = shotOf(job.subject)!;
    const script = await scriptByVersion(order.id, s.version);
    const { data } = await db
      .from("xmas_shots")
      .select(SHOT_COLS)
      .eq("script_id", script!.id)
      .eq("idx", s.idx)
      .single();
    const sh = data as ShotRow;
    const image = await signed(sh.keyframe_path, 6 * 3600);
    if (!image) throw new Error("keyframe missing");
    model = m.i2v;
    const secs = clipSeconds(sh);
    input = model.startsWith("kwaivgi/kling")
      ? {
          start_image: image,
          prompt: motionPrompt(sh),
          duration: secs > 7 ? 10 : 5,
          negative_prompt: NEGATIVE_MOTION,
        }
      : { image, prompt: motionPrompt(sh), duration: secs, resolution: m.i2vResolution };
    output = { seconds: model.startsWith("kwaivgi/kling") ? (secs > 7 ? 10 : 5) : secs };
  } else if (job.step === "music") {
    const answers = await answersOf(order.draft_id);
    const shots = (await shotsOf((await latestScript(order.id))!.id)).map((s) => ({
      chapter: s.chapter,
      duration: Number(s.duration_s),
      energy: s.energy,
    }));
    const sections = scoreSections(shots);
    const story = sections[sections.length - 1]!.to;
    const seconds = Math.min(300, Math.ceil(story + 40)); // letter, credits
    model = m.music;
    input = {
      prompt: musicPrompt(answers, choiceValue(answers, "tone"), sections),
      music_length_ms: seconds * 1000,
      force_instrumental: true,
      output_format: "mp3_high_quality",
    };
    output = { seconds };
  } else {
    // song: lyrics first, then the vocal model
    const answers = await answersOf(order.draft_id);
    const p = songPrompt(answers);
    const call = await structured<{ style: string; lyrics: string }>({
      model: m.text,
      instructions: p.instructions,
      input: p.input,
      name: "credits_song",
      schema: SONG_SCHEMA,
    });
    await openaiCost(job, call);
    model = m.song;
    input = {
      prompt: call.value.style.slice(0, 300),
      lyrics: call.value.lyrics.slice(0, 600),
      output_format: "mp3",
    };
    output = { lyrics: call.value.lyrics };
  }
  const pred = await createPrediction(model, input, await webhookUrl(job.id));
  await settle(job, { external_id: pred.id, output: { ...output, model }, progress: 10 });
}

/** Replicate finished a prediction (webhook or poll). */
export async function onPrediction(jobId: string, p: Prediction) {
  const { data } = await db.from("xmas_jobs").select(JOB_COLS).eq("id", jobId).maybeSingle();
  const job = data as OrderJob | null;
  if (!job || job.status !== "running" || job.external_id !== p.id) return;
  if (p.status !== "succeeded") {
    await retryOrFail(job, new Transient(`replicate ${p.status}: ${p.error ?? ""}`));
    await pumpOrder(job.order_id);
    return;
  }
  try {
    const order = await loadOrder(job.order_id);
    const url = outputUrl(p.output);
    if (!url) throw new Error("prediction has no output");
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download output ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const model = String(job.output?.["model"] ?? "");
    if (job.step === "animate") {
      const s = shotOf(job.subject)!;
      const path = `${base(order)}/v${s.version}/clip-${s.idx}.mp4`;
      await save(path, bytes, "video/mp4");
      const script = await scriptByVersion(order.id, s.version);
      await db
        .from("xmas_shots")
        .update({ clip_path: path })
        .eq("script_id", script!.id)
        .eq("idx", s.idx);
      const secs = Number(job.output?.["seconds"] ?? SHOT_SECONDS);
      const priced = model.startsWith("bytedance/seedance")
        ? `${model}@${M().i2vResolution}`
        : model;
      await cost(job, "replicate", model, secs, "seconds", replicateCost(priced, secs));
    } else if (job.step === "music") {
      const path = `${base(order)}/score.mp3`;
      await save(path, bytes, "audio/mpeg");
      await asset(order, "score", path);
      const secs = Number(job.output?.["seconds"] ?? 0);
      await cost(job, "replicate", model, secs, "seconds", replicateCost(model, secs));
    } else if (job.step === "song") {
      const path = `${base(order)}/song.mp3`;
      await save(path, bytes, "audio/mpeg");
      await asset(order, "song_mp3", path);
      await cost(job, "replicate", model, 1, "runs", replicateCost(model, 0));
    }
    await succeed(job, { ...(job.output ?? {}), predict_time: p.metrics?.predict_time ?? null });
    console.log(`order job ${job.step}/${job.subject} done (prediction ${p.id})`);
  } catch (e) {
    await retryOrFail(job, e);
  }
  await pumpOrder(job.order_id);
}

async function asset(order: { id: string }, kind: string, path: string) {
  await db
    .from("xmas_assets")
    .upsert({ order_id: order.id, kind, storage_path: path }, { onConflict: "order_id,kind" });
}

// ----------------------------------------------------------------------------- worker

const RENDER_STALE_MS = 45 * 60_000;

/** Hand the next ready render to the worker, with signed URLs for every input and output. */
export async function claimRender(): Promise<Record<string, unknown> | null> {
  const { data: candidates } = await db
    .from("xmas_jobs")
    .select(JOB_COLS)
    .eq("step", "assemble")
    .in("status", ["queued", "running"])
    .not("order_id", "is", null)
    .order("created_at")
    .limit(20);
  for (const c of (candidates ?? []) as OrderJob[]) {
    const isStale =
      c.status === "running" && Date.now() - Date.parse(c.updated_at) > RENDER_STALE_MS;
    if (c.status === "running" && !isStale) continue;
    const jobs = await orderJobs(c.order_id);
    const others = jobs.filter((j) => j.step !== "assemble");
    if (!others.every((j) => j.status === "succeeded")) continue;
    if (isStale && c.attempts >= MAX_ATTEMPTS) {
      await failJob(c, "Render timed out");
      continue;
    }
    const claimed = await claim(c, isStale);
    if (!claimed) continue;
    return { job: { id: claimed.id, runId: claimed.run_id }, ...(await manifest(claimed, jobs)) };
  }
  return null;
}

async function manifest(job: OrderJob, jobs: OrderJob[]) {
  const order = await loadOrder(job.order_id);
  const answers = await answersOf(order.draft_id);
  const script = (await latestScript(order.id))!;
  const shots = await shotsOf(script.id);
  const { data: poster } = await db
    .from("xmas_posters")
    .select("title, tagline, image_path, hero_path")
    .eq("draft_id", order.draft_id)
    .single();
  const { data: assets } = await db
    .from("xmas_assets")
    .select("kind, storage_path")
    .eq("order_id", order.id);
  const a = (k: string) => assets?.find((x) => x.kind === k)?.storage_path as string | undefined;
  const H = 4 * 3600;
  const bedtime = jobs.find((j) => j.step === "bedtime_story");
  const outPaths: Record<string, string> = {
    mp4_1080: `${base(order)}/movie-1080.mp4`,
    mp4_720: `${base(order)}/movie-720.mp4`,
    stocking_card_pdf: `${base(order)}/stocking-card.pdf`,
  };
  if (order.addons.includes("picture_book"))
    outPaths["picture_book_pdf"] = `${base(order)}/picture-book.pdf`;
  if (bedtime) outPaths["bedtime_mp3"] = `${base(order)}/bedtime-story.mp3`;
  const uploads: Record<string, { path: string; url: string }> = {};
  for (const [kind, path] of Object.entries(outPaths)) {
    const { data, error } = await db.storage
      .from(MEDIA)
      .createSignedUploadUrl(path, { upsert: true });
    if (error || !data) throw new Error(`upload url ${path}: ${error?.message}`);
    uploads[kind] = { path, url: data.signedUrl };
  }
  const credits = creditsOf(answers);
  const site = env("XMAS_SITE_URL") ?? "https://ourchristmasstory.org";
  return {
    order: { id: order.id, length: order.length, addons: order.addons },
    title: poster?.title ?? credits.title,
    tagline: poster?.tagline ?? "",
    poster: await signed(poster?.image_path, H),
    hero: await signed(poster?.hero_path, H),
    chapters: script.chapters,
    shots: await Promise.all(
      shots.map(async (s) => ({
        idx: s.idx,
        chapter: s.chapter,
        duration: Number(s.duration_s),
        energy: s.energy,
        narration: s.narration,
        clip: await signed(s.clip_path, H),
        audio: await signed(s.narration_path, H),
        still: await signed(s.keyframe_path, H),
      })),
    ),
    score: await signed(a("score"), H),
    song: await signed(a("song_mp3"), H),
    letter: order.letter_text
      ? { text: order.letter_text, audio: await signed(a("letter_audio"), H) }
      : null,
    bedtime: bedtime?.output
      ? {
          title: bedtime.output["title"],
          parts: await Promise.all(
            ((bedtime.output["parts"] as string[]) ?? []).map((p) => signed(p, H)),
          ),
        }
      : null,
    credits: { ...credits, brand: "Our Christmas Story" },
    names: castOf(answers).map((c) => displayName(answers, c.person)),
    shareUrl: `${site}/s/${order.share_token}`,
    uploads,
  };
}

export async function finishRender(body: { jobId: string; runId: string; outputs: string[] }) {
  const { data } = await db.from("xmas_jobs").select(JOB_COLS).eq("id", body.jobId).maybeSingle();
  const job = data as OrderJob | null;
  if (!job || job.step !== "assemble" || job.run_id !== body.runId || job.status !== "running")
    throw new HttpError(409, "stale", "This render is no longer current.");
  const order = await loadOrder(job.order_id);
  const paths: Record<string, string> = {
    mp4_1080: `${base(order)}/movie-1080.mp4`,
    mp4_720: `${base(order)}/movie-720.mp4`,
    stocking_card_pdf: `${base(order)}/stocking-card.pdf`,
    picture_book_pdf: `${base(order)}/picture-book.pdf`,
    bedtime_mp3: `${base(order)}/bedtime-story.mp3`,
  };
  for (const kind of body.outputs) if (paths[kind]) await asset(order, kind, paths[kind]);
  const { data: poster } = await db
    .from("xmas_posters")
    .select("image_path")
    .eq("draft_id", order.draft_id)
    .single();
  if (poster?.image_path) await asset(order, "poster", poster.image_path);
  await succeed(job);
  await db
    .from("xmas_orders")
    .update({ status: "delivered", delivered_at: now() })
    .eq("id", order.id)
    .eq("status", "animating");
  console.log(`order ${order.id} delivered`);
}

export async function failRender(body: { jobId: string; runId: string; error: string }) {
  const { data } = await db.from("xmas_jobs").select(JOB_COLS).eq("id", body.jobId).maybeSingle();
  const job = data as OrderJob | null;
  if (!job || job.run_id !== body.runId) return;
  await retryOrFail(job, new Error(`render: ${String(body.error).slice(0, 400)}`));
}

// ----------------------------------------------------------------------------- tick

/** Every minute from pg_cron: move every open order along and flag late ones. */
export async function tick() {
  const { data } = await db
    .from("xmas_orders")
    .select("id, status, script_approved_at, late_alert_sent_at")
    .in("status", ["paid", "writing_script", "review_script", "animating"])
    .order("created_at")
    .limit(50);
  let pumped = 0;
  for (const o of data ?? []) {
    if (o.status === "paid") await startOrder(o.id);
    else await pumpOrder(o.id);
    pumped++;
    if (
      o.status === "animating" &&
      o.script_approved_at &&
      !o.late_alert_sent_at &&
      Date.now() - Date.parse(o.script_approved_at) > 20 * 3600_000
    ) {
      await db.from("xmas_orders").update({ late_alert_sent_at: now() }).eq("id", o.id);
      console.warn(`LATE: order ${o.id} is over 20h since approval`);
    }
  }
  // Once an hour (pg_cron calls every minute): retention sweep.
  if (new Date().getUTCMinutes() === 17)
    EdgeRuntime.waitUntil(sweep().catch((e) => console.error("sweep", e)));
  return { pumped };
}
