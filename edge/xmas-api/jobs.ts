// Real generation: story, characters and poster as rows in xmas_jobs.
//
// There is no queue service. Every status poll "pumps": it claims runnable jobs with an
// atomic conditional update and runs each one in the background (EdgeRuntime.waitUntil).
// A job that dies mid-run (isolate killed) is reclaimed once its row has been quiet for
// STALE_MS, up to MAX_ATTEMPTS. Writes from a run are guarded by its run_id, so a stale
// run can never overwrite a newer one.

import { castOf, characterBrief, displayName, posterTitle } from "../../src/lib/ai/brief";
import { costOf, models } from "../../src/lib/ai/models";
import {
  characterPrompt,
  DESCRIBE_PHOTO_INSTRUCTIONS,
  posterPrompt,
  STORY_SCHEMA,
  storyPrompt,
  type StoryOutline,
} from "../../src/lib/ai/prompts";
import { heroPrompt } from "../../src/lib/ai/production";
import type { CharacterView, GenerationStatus } from "../../src/lib/api-types";
import { getAt } from "../../src/lib/funnel/answers";
import type { Answers } from "../../src/lib/funnel/types";
import { db, env, MEDIA, UPLOADS } from "./db";
import { describePhoto, editImage, generateImage, Refusal, structured, type Call } from "./openai";

type Step = "story" | "characters" | "poster" | "hero";
type Job = {
  id: string;
  draft_id: string;
  step: Step;
  subject: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  run_id: string | null;
  started_at: string | null;
  updated_at: string;
  error: string | null;
};

const STALE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const MAX_PARALLEL_IMAGES = 4;
/** Rough durations, only for the progress bars (measured in the stage 3 smoke test). */
const EXPECTED_S: Record<Step, number> = { story: 15, characters: 15, poster: 18, hero: 35 };
const GEN_STEPS: Step[] = ["story", "characters", "poster", "hero"];

const terminal = (s: string) => s === "succeeded" || s === "failed" || s === "cancelled";
const M = () => models(env);

// ----------------------------------------------------------------------------- scheduling

export async function createJobs(draftId: string, answers: Answers) {
  const cast = castOf(answers);
  const { error: e1 } = await db.from("xmas_characters").upsert(
    cast.map((c, i) => ({
      draft_id: draftId,
      person_key: c.person,
      kind: c.kind,
      display_name: displayName(answers, c.person),
      sort_order: i,
      source: getAt(answers, `photos.${c.person}`) ? "photo" : "description",
      status: "queued",
    })),
    { onConflict: "draft_id,person_key", ignoreDuplicates: true },
  );
  if (e1) throw e1;
  const { error: e2 } = await db
    .from("xmas_jobs")
    .upsert(
      [
        { draft_id: draftId, step: "story", subject: "" },
        ...cast.map((c) => ({ draft_id: draftId, step: "characters", subject: c.person })),
      ],
      { onConflict: "draft_id,step,subject", ignoreDuplicates: true },
    );
  if (e2) throw e2;
}

export async function createPosterJob(draftId: string, answers: Answers) {
  await db.from("xmas_posters").upsert(
    {
      draft_id: draftId,
      title: posterTitle(answers),
      tagline: "Based on a true story",
      status: "queued",
    },
    { onConflict: "draft_id", ignoreDuplicates: true },
  );
  await db.from("xmas_jobs").upsert(
    [
      { draft_id: draftId, step: "poster", subject: "" },
      // The preview's hero still: the cast together in a wide scene, after the poster.
      { draft_id: draftId, step: "hero", subject: "" },
    ],
    { onConflict: "draft_id,step,subject", ignoreDuplicates: true },
  );
}

/** Put a job back in the queue from scratch (redraw, retry). */
export async function requeue(draftId: string, step: Step, subject = "") {
  await db
    .from("xmas_jobs")
    .update({
      status: "queued",
      attempts: 0,
      progress: 0,
      error: null,
      run_id: null,
      started_at: null,
      finished_at: null,
    })
    .eq("draft_id", draftId)
    .eq("step", step)
    .eq("subject", subject);
  if (step === "characters")
    await db
      .from("xmas_characters")
      .update({ status: "queued" })
      .eq("draft_id", draftId)
      .eq("person_key", subject);
  if (step === "poster")
    await db.from("xmas_posters").update({ status: "queued" }).eq("draft_id", draftId);
}

async function loadJobs(draftId: string): Promise<Job[]> {
  const { data, error } = await db
    .from("xmas_jobs")
    .select("id, draft_id, step, subject, status, attempts, run_id, started_at, updated_at, error")
    .eq("draft_id", draftId)
    .in("step", GEN_STEPS);
  if (error) throw error;
  return (data ?? []) as Job[];
}

/** Claim and start every runnable job of a draft. Cheap when there is nothing to do. */
export async function pump(draftId: string): Promise<void> {
  const jobs = await loadJobs(draftId);
  const now = Date.now();
  const stale = (j: Job) => j.status === "running" && now - Date.parse(j.updated_at) > STALE_MS;
  let images = jobs.filter((j) => j.step !== "story" && j.status === "running" && !stale(j)).length;
  for (const j of jobs) {
    if (j.status !== "queued" && !stale(j)) continue;
    if (
      j.step === "poster" &&
      !jobs.filter((x) => x.step !== "poster" && x.step !== "hero").every((x) => terminal(x.status))
    )
      continue;
    if (j.step === "hero" && jobs.find((x) => x.step === "poster")?.status !== "succeeded")
      continue;
    if (j.step !== "story" && images >= MAX_PARALLEL_IMAGES) continue;
    if (stale(j) && j.attempts >= MAX_ATTEMPTS) {
      await fail(j, j.error ?? "Timed out");
      continue;
    }
    const claimed = await claim(j, stale(j));
    if (!claimed) continue;
    if (j.step !== "story") images++;
    EdgeRuntime.waitUntil(run(claimed));
  }
}

async function claim(j: Job, wasStale: boolean): Promise<Job | null> {
  const runId = crypto.randomUUID();
  let q = db
    .from("xmas_jobs")
    .update({
      status: "running",
      attempts: j.attempts + 1,
      run_id: runId,
      started_at: new Date().toISOString(),
      progress: 0,
    })
    .eq("id", j.id);
  q = wasStale ? q.eq("status", "running").eq("run_id", j.run_id ?? "") : q.eq("status", "queued");
  const { data } = await q
    .select("id, draft_id, step, subject, status, attempts, run_id, started_at, updated_at, error")
    .maybeSingle();
  return (data as Job | null) ?? null;
}

async function run(job: Job): Promise<void> {
  const t0 = Date.now();
  try {
    if (job.step === "story") await runStory(job);
    else if (job.step === "characters") await runCharacter(job);
    else if (job.step === "hero") await runHero(job);
    else await runPoster(job);
    await settle(job, {
      status: "succeeded",
      progress: 100,
      finished_at: new Date().toISOString(),
      error: null,
    });
    console.log(
      `job ${job.step}/${job.subject} ok in ${Date.now() - t0}ms (attempt ${job.attempts})`,
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`job ${job.step}/${job.subject} attempt ${job.attempts} failed:`, msg);
    if (job.attempts >= MAX_ATTEMPTS || e instanceof Refusal) await fail(job, msg);
    else await settle(job, { status: "queued", error: msg.slice(0, 500) });
  }
  if (job.step === "characters")
    await afterCharacter(job.draft_id).catch((e) => console.error("afterCharacter", e));
}

async function settle(job: Job, patch: Record<string, unknown>) {
  await db
    .from("xmas_jobs")
    .update(patch)
    .eq("id", job.id)
    .eq("run_id", job.run_id ?? "");
  if (job.step === "characters" && typeof patch["status"] === "string")
    await db
      .from("xmas_characters")
      .update({ status: patch["status"], progress: patch["status"] === "succeeded" ? 100 : 0 })
      .eq("draft_id", job.draft_id)
      .eq("person_key", job.subject);
  if (job.step === "poster" && typeof patch["status"] === "string")
    await db.from("xmas_posters").update({ status: patch["status"] }).eq("draft_id", job.draft_id);
}

async function fail(job: Job, msg: string) {
  await settle(job, {
    status: "failed",
    error: msg.slice(0, 500),
    finished_at: new Date().toISOString(),
  });
  // A redraw that finally failed must not keep its photos either.
  if (job.step === "characters") await deleteUploads(job.draft_id, "adjust", job.subject);
}

// ----------------------------------------------------------------------------- helpers

async function answersOf(draftId: string): Promise<Answers> {
  const { data, error } = await db.from("xmas_drafts").select("answers").eq("id", draftId).single();
  if (error) throw error;
  return data.answers as Answers;
}

async function recordCost(job: Job, call: Call<unknown>) {
  const usd = costOf(call.model, call.usage);
  if (!usd) console.warn(`no price for ${call.model}`);
  const units = (call.usage?.input_tokens ?? 0) + (call.usage?.output_tokens ?? 0);
  await db.from("xmas_costs").insert({
    draft_id: job.draft_id,
    job_id: job.id,
    provider: "openai",
    model: call.model,
    units,
    unit: "tokens",
    usd: Number(usd.toFixed(4)),
  });
}

async function download(bucket: string, path: string): Promise<Blob> {
  const { data, error } = await db.storage.from(bucket).download(path);
  if (error || !data) throw new Error(`download ${path}: ${error?.message ?? "missing"}`);
  return data;
}

async function saveImage(path: string, bytes: Uint8Array) {
  const { error } = await db.storage
    .from(MEDIA)
    .upload(path, bytes, { contentType: "image/webp", upsert: true });
  if (error) throw new Error(`upload ${path}: ${error.message}`);
}

/** Delete a draft's uploads of one purpose (optionally one person) from storage, mark them deleted. */
export async function deleteUploads(
  draftId: string,
  purpose: "source" | "adjust",
  person?: string,
) {
  let q = db
    .from("xmas_uploads")
    .select("storage_path")
    .eq("draft_id", draftId)
    .eq("purpose", purpose)
    .is("deleted_at", null);
  if (person) q = q.eq("person_key", person);
  const { data } = await q;
  const paths = (data ?? []).map((r) => r.storage_path as string);
  if (!paths.length) return;
  const { error } = await db.storage.from(UPLOADS).remove(paths);
  if (error) throw new Error(`delete uploads: ${error.message}`);
  await db
    .from("xmas_uploads")
    .update({ deleted_at: new Date().toISOString() })
    .in("storage_path", paths);
}

/** Source photos go once the characters are approved and none is still being drawn. */
export async function afterCharacter(draftId: string) {
  const [{ data: chars }, jobs] = await Promise.all([
    db.from("xmas_characters").select("approved_at").eq("draft_id", draftId),
    loadJobs(draftId),
  ]);
  const approved = (chars ?? []).some((c) => c.approved_at);
  const drawing = jobs.some((j) => j.step === "characters" && !terminal(j.status));
  if (approved && !drawing) await deleteUploads(draftId, "source");
}

// ----------------------------------------------------------------------------- steps

async function runStory(job: Job) {
  const answers = await answersOf(job.draft_id);
  const { instructions, input } = storyPrompt(answers, castOf(answers));
  const call = await structured<StoryOutline>({
    model: M().text,
    instructions,
    input,
    name: "story_outline",
    schema: STORY_SCHEMA,
  });
  await recordCost(job, call);
  const out = call.value;
  const { error } = await db.from("xmas_stories").upsert({
    draft_id: job.draft_id,
    title: posterTitle(answers),
    tagline: out.tagline,
    synopsis: out.synopsis,
    chapters: out.chapters,
    poster_scene: out.poster_scene,
    model: call.model,
  });
  if (error) throw error;
}

async function runCharacter(job: Job) {
  const person = job.subject;
  const answers = await answersOf(job.draft_id);
  const { data: c, error } = await db
    .from("xmas_characters")
    .select("kind, display_name, image_path")
    .eq("draft_id", job.draft_id)
    .eq("person_key", person)
    .single();
  if (error) throw error;
  const cast = castOf(answers);
  const index = Math.max(
    0,
    cast.findIndex((m) => m.person === person),
  );
  const member = cast[index] ?? { person, kind: c.kind };

  // Adjust photos first (a redraw), then the original photo if it is still kept.
  const { data: ups } = await db
    .from("xmas_uploads")
    .select("storage_path, purpose")
    .eq("draft_id", job.draft_id)
    .eq("person_key", person)
    .is("deleted_at", null)
    .order("purpose", { ascending: true }); // adjust < source
  const photos = await Promise.all(
    (ups ?? []).slice(0, 4).map((u) => download(UPLOADS, u.storage_path as string)),
  );
  const hadAdjust = (ups ?? []).some((u) => u.purpose === "adjust");

  const m = M();
  let call: Call<Uint8Array>;
  let source: "photo" | "description" | "refusal_fallback" = photos.length
    ? "photo"
    : "description";
  let notice: string | null = null;
  if (photos.length) {
    try {
      // Test switch: set the secret XMAS_SIMULATE_PHOTO_REFUSAL=1 to exercise the fallback.
      if (env("XMAS_SIMULATE_PHOTO_REFUSAL") === "1") throw new Refusal("simulated refusal");
      call = await editImage({
        model: m.image,
        quality: m.imageQuality,
        images: photos,
        prompt: characterPrompt(answers, member, index, true),
      });
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      // The photo can't be used: describe it in neutral terms and draw from that.
      console.warn(`photo refused for ${person}: ${e.message}`);
      let desc = "";
      try {
        const d = await describePhoto({
          model: m.text,
          instructions: DESCRIBE_PHOTO_INSTRUCTIONS,
          image: photos[0]!,
        });
        await recordCost(job, d);
        desc = d.value;
      } catch (e2) {
        if (!(e2 instanceof Refusal)) throw e2;
      }
      const prompt = `${characterPrompt(answers, member, index, false)}${desc ? ` Appearance: ${desc}` : ""}`;
      call = await generateImage({ model: m.image, quality: m.imageQuality, prompt });
      source = "refusal_fallback";
      notice = `We couldn't use the photo of ${c.display_name}, so we drew ${c.display_name} from a description. Tap Adjust to try another photo.`;
    }
  } else {
    call = await generateImage({
      model: m.image,
      quality: m.imageQuality,
      prompt: characterPrompt(answers, member, index, false),
    });
  }
  await recordCost(job, call);

  const path = `${job.draft_id}/characters/${person}-${Date.now()}.webp`;
  await saveImage(path, call.value);
  await db
    .from("xmas_characters")
    .update({ image_path: path, source, refusal_reason: notice })
    .eq("draft_id", job.draft_id)
    .eq("person_key", person);
  if (c.image_path && c.image_path !== path && !c.image_path.startsWith("mock:"))
    await db.storage.from(MEDIA).remove([c.image_path]);
  // Adjust photos are deleted as soon as the redraw is done.
  if (hadAdjust) await deleteUploads(job.draft_id, "adjust", person);
}

async function runPoster(job: Job) {
  const answers = await answersOf(job.draft_id);
  const [{ data: story }, { data: chars }, { data: poster }] = await Promise.all([
    db
      .from("xmas_stories")
      .select("tagline, poster_scene")
      .eq("draft_id", job.draft_id)
      .maybeSingle(),
    db
      .from("xmas_characters")
      .select("person_key, kind, display_name, image_path")
      .eq("draft_id", job.draft_id)
      .not("image_path", "is", null)
      .order("sort_order"),
    db.from("xmas_posters").select("image_path").eq("draft_id", job.draft_id).single(),
  ]);
  const title = posterTitle(answers);
  const tagline = story?.tagline?.trim() || "Based on a true story";
  const scene =
    story?.poster_scene?.trim() ||
    "The whole cast rides a wooden sledge through the snow together.";
  const drawn = (chars ?? []).filter((c) => !String(c.image_path).startsWith("mock:"));
  // Role words come from the brief ("an adult man", "a dog (black coat, Labrador)"); cut at ";".
  const cast = drawn.map((c) => ({
    name: c.display_name as string,
    kind: c.kind as "human" | "dog" | "cat",
    role: characterBrief(answers, c.person_key as string).split(";")[0]!,
  }));
  const m = M();
  const prompt = posterPrompt({ title, tagline, scene, cast });
  const call = drawn.length
    ? await editImage({
        model: m.poster,
        quality: m.posterQuality,
        prompt,
        images: await Promise.all(drawn.map((c) => download(MEDIA, c.image_path as string))),
      })
    : await generateImage({ model: m.poster, quality: m.posterQuality, prompt });
  await recordCost(job, call);
  const path = `${job.draft_id}/poster-${Date.now()}.webp`;
  await saveImage(path, call.value);
  await db
    .from("xmas_posters")
    .update({ image_path: path, title, tagline, title_overlay: false })
    .eq("draft_id", job.draft_id);
  if (poster?.image_path && !poster.image_path.startsWith("mock:"))
    await db.storage.from(MEDIA).remove([poster.image_path]);
}

async function runHero(job: Job) {
  const answers = await answersOf(job.draft_id);
  const [{ data: story }, { data: chars }, { data: poster }] = await Promise.all([
    db.from("xmas_stories").select("chapters").eq("draft_id", job.draft_id).maybeSingle(),
    db
      .from("xmas_characters")
      .select("person_key, display_name, image_path")
      .eq("draft_id", job.draft_id)
      .not("image_path", "is", null)
      .order("sort_order"),
    db.from("xmas_posters").select("hero_path").eq("draft_id", job.draft_id).single(),
  ]);
  const drawn = (chars ?? []).filter((c) => !String(c.image_path).startsWith("mock:"));
  if (!drawn.length) return;
  const first = (story?.chapters as { beat?: string }[] | undefined)?.[0]?.beat;
  const scene =
    first?.trim() || "The whole cast together on a snowy evening outside a glowing cottage.";
  const refs = drawn.map((c) => ({
    key: c.person_key as string,
    name: c.display_name as string,
    role: characterBrief(answers, c.person_key as string).split(";")[0]!,
  }));
  const m = M();
  const call = await editImage({
    model: m.image,
    quality: m.keyframeQuality,
    size: "1536x1024",
    prompt: heroPrompt(scene, refs),
    images: await Promise.all(drawn.map((c) => download(MEDIA, c.image_path as string))),
  });
  await recordCost(job, call);
  const path = `${job.draft_id}/hero-${Date.now()}.webp`;
  await saveImage(path, call.value);
  await db.from("xmas_posters").update({ hero_path: path }).eq("draft_id", job.draft_id);
  if (poster?.hero_path) await db.storage.from(MEDIA).remove([poster.hero_path]);
}

// ----------------------------------------------------------------------------- status

const estimate = (j: Job | undefined) => {
  if (!j) return 0;
  if (j.status === "succeeded") return 100;
  if (j.status !== "running" || !j.started_at) return 0;
  const s = (Date.now() - Date.parse(j.started_at)) / 1000;
  // Ease towards 95% so a slow call never looks finished.
  return Math.min(95, Math.round(95 * (1 - Math.exp(-s / (EXPECTED_S[j.step] * 0.6)))));
};

const viewStatus = (j: Job | undefined): CharacterView["status"] => j?.status ?? "queued";

export async function realStatus(draftId: string): Promise<GenerationStatus> {
  await pump(draftId);
  const [jobs, { data: chars }, { data: poster }] = await Promise.all([
    loadJobs(draftId),
    db
      .from("xmas_characters")
      .select("person_key, kind, display_name, image_path, redraws_used, refusal_reason")
      .eq("draft_id", draftId)
      .order("sort_order"),
    db
      .from("xmas_posters")
      .select("title, tagline, image_path")
      .eq("draft_id", draftId)
      .maybeSingle(),
  ]);
  const job = (step: Step, subject = "") =>
    jobs.find((j) => j.step === step && j.subject === subject);
  const paths = [...(chars ?? []).map((c) => c.image_path), poster?.image_path].filter(
    (p): p is string => typeof p === "string" && !p.startsWith("mock:"),
  );
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await db.storage.from(MEDIA).createSignedUrls(paths, 3600);
    data?.forEach((s) => s.path && s.signedUrl && urls.set(s.path, s.signedUrl));
  }
  const story = job("story");
  const characters: CharacterView[] = (chars ?? []).map((c) => {
    const j = job("characters", c.person_key);
    const status = viewStatus(j);
    return {
      personKey: c.person_key,
      name: c.display_name,
      kind: c.kind,
      progress: estimate(j),
      status,
      image: status === "succeeded" && c.image_path ? (urls.get(c.image_path) ?? null) : null,
      imageId: status === "succeeded" ? c.image_path : null,
      canRedraw: (c.redraws_used ?? 0) < 1,
      notice: c.refusal_reason,
    };
  });
  const pj = job("poster");
  return {
    story: { progress: estimate(story), status: viewStatus(story) },
    characters,
    poster: poster
      ? {
          title: poster.title,
          tagline: poster.tagline,
          progress: estimate(pj),
          status: viewStatus(pj),
          image:
            pj?.status === "succeeded" && poster.image_path
              ? (urls.get(poster.image_path) ?? null)
              : null,
          imageId: pj?.status === "succeeded" ? poster.image_path : null,
        }
      : null,
  };
}
