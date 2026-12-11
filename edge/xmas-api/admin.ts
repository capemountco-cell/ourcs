// Owner-only admin: orders, per-step job states, rerun a step, cost per order, Stripe
// refund link, review moderation, comped test orders and the landing page's sample movie.
// Every route requires the x-admin-key header (XMAS_ADMIN_KEY secret).

import { quote, isLength } from "../../src/lib/pricing";
import { branchOf, kidsCount } from "../../src/lib/funnel/answers";
import type { Answers } from "../../src/lib/funnel/types";
import { db, env, HttpError, MEDIA } from "./db";
import { orderJobs, pumpOrder, resetJob, signed, startOrder } from "./pipeline";
import { models, replicateEstimate } from "../../src/lib/ai/models";
import { motionPrompt, storySecondsFor, type ScriptShot } from "../../src/lib/ai/production";
import { createPrediction, getModel, getPrediction, outputUrl } from "./replicate";

export async function adminOrders() {
  const { data: orders } = await db
    .from("xmas_orders")
    .select(
      "id, draft_id, order_token, status, length, addons, amount_cents, comped, created_at, paid_at, script_approved_at, delivered_at, late_alert_sent_at, stripe_payment_intent_id, email",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  const ids = (orders ?? []).map((o) => o.draft_id);
  const [{ data: costs }, { data: posters }, { data: failed }] = await Promise.all([
    db
      .from("xmas_costs")
      .select("draft_id, usd")
      .in("draft_id", ids.length ? ids : ["-"]),
    db
      .from("xmas_posters")
      .select("draft_id, title")
      .in("draft_id", ids.length ? ids : ["-"]),
    db
      .from("xmas_jobs")
      .select("order_id")
      .eq("status", "failed")
      .in("draft_id", ids.length ? ids : ["-"]),
  ]);
  // Jobs parked because a provider is out of credit or rate limiting.
  const { data: waiting } = await db
    .from("xmas_jobs")
    .select("order_id, error")
    .eq("status", "queued")
    .not("order_id", "is", null)
    .or("error.ilike.replicate 402%,error.ilike.replicate 429%,error.ilike.%insufficient_quota%");
  return (orders ?? []).map((o) => ({
    ...o,
    title: posters?.find((p) => p.draft_id === o.draft_id)?.title ?? "",
    costUsd: Number(
      (costs ?? [])
        .filter((c) => c.draft_id === o.draft_id)
        .reduce((s, c) => s + Number(c.usd), 0)
        .toFixed(2),
    ),
    failedJobs: (failed ?? []).filter((f) => f.order_id === o.id).length,
    // Credit still to buy: orders paid but not animated yet.
    replicateNeededUsd: ["paid", "writing_script", "review_script", "animating"].includes(o.status)
      ? replicateEstimate({
          storySeconds: isLength(o.length) ? storySecondsFor(o.length) : 90,
          addons: o.addons ?? [],
          ...models(env),
        })
      : 0,
    waitingOn: [
      ...new Set(
        (waiting ?? [])
          .filter((w) => w.order_id === o.id)
          .map((w) => (String(w.error).startsWith("replicate") ? "Replicate" : "OpenAI")),
      ),
    ],
    late:
      !!o.late_alert_sent_at ||
      (o.status === "animating" &&
        !!o.script_approved_at &&
        Date.now() - Date.parse(o.script_approved_at) > 20 * 3600_000),
    stripeUrl: o.stripe_payment_intent_id
      ? `https://dashboard.stripe.com/payments/${o.stripe_payment_intent_id}`
      : null,
  }));
}

export async function adminOrder(id: unknown) {
  if (typeof id !== "string") throw new HttpError(400, "bad_request", "id required");
  const { data: o } = await db.from("xmas_orders").select("*").eq("id", id).maybeSingle();
  if (!o) throw new HttpError(404, "not_found", "No such order");
  const [{ data: preJobs }, jobs, { data: costs }] = await Promise.all([
    db
      .from("xmas_jobs")
      .select("id, step, subject, status, attempts, error, updated_at")
      .eq("draft_id", o.draft_id)
      .is("order_id", null),
    orderJobs(id),
    db
      .from("xmas_costs")
      .select("provider, model, units, unit, usd, created_at, job_id")
      .eq("draft_id", o.draft_id)
      .order("created_at"),
  ]);
  const byModel: Record<string, number> = {};
  for (const c of costs ?? [])
    byModel[`${c.provider} ${c.model}`] =
      (byModel[`${c.provider} ${c.model}`] ?? 0) + Number(c.usd);
  return {
    order: o,
    jobs: [
      ...(preJobs ?? []).map((j) => ({ ...j, phase: "preview" })),
      ...jobs.map((j) => ({
        id: j.id,
        step: j.step,
        subject: j.subject,
        status: j.status,
        attempts: j.attempts,
        error: j.error,
        updated_at: j.updated_at,
        phase: "order",
      })),
    ],
    costs: {
      totalUsd: Number((costs ?? []).reduce((s, c) => s + Number(c.usd), 0).toFixed(4)),
      byModel: Object.fromEntries(
        Object.entries(byModel).map(([k, v]) => [k, Number(v.toFixed(4))]),
      ),
    },
    stripeUrl: o.stripe_payment_intent_id
      ? `https://dashboard.stripe.com/payments/${o.stripe_payment_intent_id}`
      : null,
  };
}

export async function adminRerun(jobId: unknown) {
  if (typeof jobId !== "string") throw new HttpError(400, "bad_request", "jobId required");
  const { data: j } = await db
    .from("xmas_jobs")
    .select("id, order_id, step, subject")
    .eq("id", jobId)
    .maybeSingle();
  if (!j?.order_id) throw new HttpError(404, "not_found", "Order job not found");
  await resetJob(j.id);
  // A shot's still or clip is kept once made, so clear it to make it again. A new still
  // means a new clip too.
  const shot = /^v(\d+):(\d+)$/.exec(j.subject ?? "");
  if (shot && (j.step === "keyframes" || j.step === "animate")) {
    const { data: sc } = await db
      .from("xmas_scripts")
      .select("id")
      .eq("order_id", j.order_id)
      .eq("version", Number(shot[1]))
      .maybeSingle();
    if (sc) {
      await db
        .from("xmas_shots")
        .update(
          j.step === "keyframes" ? { keyframe_path: null, clip_path: null } : { clip_path: null },
        )
        .eq("script_id", sc.id)
        .eq("idx", Number(shot[2]));
      if (j.step === "keyframes") {
        const { data: anim } = await db
          .from("xmas_jobs")
          .select("id, status")
          .eq("order_id", j.order_id)
          .eq("step", "animate")
          .eq("subject", j.subject)
          .maybeSingle();
        if (anim && anim.status !== "queued") await resetJob(anim.id);
      }
    }
  }
  // A rerun after delivery re-renders: the order goes back to animating.
  if (j.step !== "script")
    await db
      .from("xmas_orders")
      .update({ status: "animating", delivered_at: null })
      .eq("id", j.order_id)
      .eq("status", "delivered");
  if (j.step !== "assemble")
    await db
      .from("xmas_jobs")
      .update({ status: "queued", run_id: null })
      .eq("order_id", j.order_id)
      .eq("step", "assemble")
      .eq("status", "succeeded");
  await pumpOrder(j.order_id);
  return { ok: true };
}

export async function adminReviews() {
  const { data } = await db
    .from("xmas_reviews")
    .select(
      "id, order_id, author_name, relation_label, rating, title, body, verified, status, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
}

export async function adminModerate(id: unknown, action: unknown) {
  if (typeof id !== "string" || (action !== "approve" && action !== "reject"))
    throw new HttpError(400, "bad_request", "id and action required");
  const t = new Date().toISOString();
  await db
    .from("xmas_reviews")
    .update(
      action === "approve"
        ? { status: "approved", moderated_at: t, published_at: t }
        : { status: "rejected", moderated_at: t, published_at: null },
    )
    .eq("id", id);
  return { ok: true };
}

/** An order without payment (acceptance test, gifts). Marked comped, never charged. */
export async function adminTestOrder(body: {
  previewToken?: unknown;
  length?: unknown;
  addons?: unknown;
}) {
  if (typeof body.previewToken !== "string" || !isLength(body.length))
    throw new HttpError(400, "bad_request", "previewToken and length required");
  const { data: d } = await db
    .from("xmas_drafts")
    .select("id, answers")
    .eq("preview_token", body.previewToken)
    .maybeSingle();
  if (!d) throw new HttpError(404, "not_found", "No such preview");
  const answers = d.answers as Answers;
  const q = quote({
    length: body.length,
    addons: body.addons,
    extraKids: kidsCount(answers),
    kids: branchOf(answers) !== "partner",
  });
  const { data: existing } = await db
    .from("xmas_orders")
    .select("id")
    .eq("draft_id", d.id)
    .maybeSingle();
  if (existing) throw new HttpError(409, "exists", "This preview already has an order");
  const { data: o, error } = await db
    .from("xmas_orders")
    .insert({
      draft_id: d.id,
      status: "paid",
      comped: true,
      length: q.length,
      addons: q.deliverables,
      extra_kids: q.extraKids,
      line_items: q.items,
      amount_cents: 0,
      paid_at: new Date().toISOString(),
    })
    .select("id, order_token")
    .single();
  if (error || !o) throw error ?? new Error("order not created");
  await db.from("xmas_drafts").update({ status: "ordered", length: q.length }).eq("id", d.id);
  await startOrder(o.id);
  return { orderId: o.id, orderToken: o.order_token };
}

/** Copy a delivered order's movie and poster to the landing page's sample slot. */
export async function adminSetSample(orderId: unknown) {
  if (typeof orderId !== "string") throw new HttpError(400, "bad_request", "orderId required");
  const { data: assets } = await db
    .from("xmas_assets")
    .select("kind, storage_path")
    .eq("order_id", orderId);
  const get = (k: string) => assets?.find((a) => a.kind === k)?.storage_path;
  const pairs: [string | undefined, string][] = [
    [get("mp4_720"), "samples/sample-720.mp4"],
    [get("mp4_1080"), "samples/sample-1080.mp4"],
    [get("poster"), "samples/sample-poster.webp"],
  ];
  for (const [from, to] of pairs) {
    if (!from) continue;
    await db.storage.from(MEDIA).remove([to]);
    const { error } = await db.storage.from(MEDIA).copy(from, to);
    if (error) throw new Error(`copy ${from}: ${error.message}`);
  }
  return { ok: true };
}

/** The sample movie for the landing and preview pages (signed, 6 hours). */
export async function sample() {
  const [video, videoHd, poster] = await Promise.all([
    signed("samples/sample-720.mp4", 6 * 3600),
    signed("samples/sample-1080.mp4", 6 * 3600),
    signed("samples/sample-poster.webp", 6 * 3600),
  ]);
  return { video, videoHd, poster };
}

async function listAll(prefix: string): Promise<string[]> {
  const out: string[] = [];
  const { data } = await db.storage.from(MEDIA).list(prefix, { limit: 1000 });
  for (const e of data ?? []) {
    const path = `${prefix}/${e.name}`;
    if (e.id) out.push(path);
    else out.push(...(await listAll(path)));
  }
  return out;
}

/** Every generated file of an order (preview and production), as 1-hour signed links. */
export async function adminExport(orderId: unknown) {
  if (typeof orderId !== "string") throw new HttpError(400, "bad_request", "id required");
  const { data: o } = await db
    .from("xmas_orders")
    .select("id, draft_id")
    .eq("id", orderId)
    .maybeSingle();
  if (!o) throw new HttpError(404, "not_found", "No such order");
  const paths = [...(await listAll(o.draft_id)), ...(await listAll(`orders/${o.id}`))];
  const files: { path: string; url: string }[] = [];
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await db.storage.from(MEDIA).createSignedUrls(paths.slice(i, i + 100), 3600);
    for (const s of data ?? [])
      if (s.signedUrl && s.path) files.push({ path: s.path, url: s.signedUrl });
  }
  return { files };
}

// ----------------------------------------------------------------------------- stripe check

const NEEDED_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "charge.refunded",
];

/**
 * Is Stripe wired to this app? Checks that the key works and that a webhook endpoint
 * points at this function with the events the order flow needs. Returns no secrets.
 */
export async function adminStripe() {
  const { env } = await import("./db");
  const { stripe } = await import("./stripe");
  const testMode = !!env("XMAS_STRIPE_SECRET_KEY");
  const key = env("XMAS_STRIPE_SECRET_KEY") ?? env("STRIPE_SECRET_KEY") ?? "";
  const ours = `${env("SUPABASE_URL")}/functions/v1/xmas-api/stripe/webhook`;
  type Endpoint = {
    id: string;
    url: string;
    status: string;
    livemode: boolean;
    enabled_events: string[];
  };
  const list = await stripe<{ data: Endpoint[] }>("GET", "/webhook_endpoints?limit=100");
  const endpoints = list.data.map((e) => {
    const all = e.enabled_events.includes("*");
    return {
      id: e.id,
      url: e.url,
      status: e.status,
      livemode: e.livemode,
      ours: e.url === ours,
      missingEvents: all ? [] : NEEDED_EVENTS.filter((n) => !e.enabled_events.includes(n)),
    };
  });
  const mine = endpoints.filter((e) => e.ours && e.status === "enabled");
  return {
    keyMode: key.startsWith("sk_live") || key.startsWith("rk_live") ? "live" : "test",
    usingTestOverride: testMode,
    webhookUrl: ours,
    webhookSecretsSet: {
      STRIPE_WEBHOOK_SECRET: !!env("STRIPE_WEBHOOK_SECRET"),
      XMAS_STRIPE_WEBHOOK_SECRET: !!env("XMAS_STRIPE_WEBHOOK_SECRET"),
    },
    ready: mine.length > 0 && mine.every((e) => e.missingEvents.length === 0),
    endpoints: endpoints.map(({ id, url, status, livemode, ours: o, missingEvents }) => ({
      id,
      // Other apps share this Stripe account: show only the host of their endpoints.
      url: o ? url : new URL(url).host,
      status,
      livemode,
      ours: o,
      missingEvents: o ? missingEvents : undefined,
    })),
  };
}

/**
 * Creates this app's own webhook endpoint in Stripe (refuses if one exists). Stripe shows
 * the signing secret only now: the caller stores it as XMAS_STRIPE_WEBHOOK_SECRET.
 */
export async function adminStripeWebhook() {
  const { env } = await import("./db");
  const { stripe } = await import("./stripe");
  const url = `${env("SUPABASE_URL")}/functions/v1/xmas-api/stripe/webhook`;
  type Endpoint = { id: string; url: string; secret?: string };
  const list = await stripe<{ data: Endpoint[] }>("GET", "/webhook_endpoints?limit=100");
  if (list.data.some((e) => e.url === url))
    throw new HttpError(409, "exists", "A webhook for this app already exists in Stripe.");
  const e = await stripe<Endpoint>("POST", "/webhook_endpoints", {
    url,
    enabled_events: NEEDED_EVENTS,
    description: "Our Christmas Story (xmas-api on fillsign)",
    metadata: { app: "xmas" },
  });
  return { id: e.id, secret: e.secret };
}

/** A Replicate model's input schema and description (read-only, to check options and price). */
export async function adminReplicateModel(name: unknown) {
  if (typeof name !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(name))
    throw new HttpError(400, "bad_request", "name=owner/model required");
  const m = await getModel(name);
  const input = m.latest_version?.openapi_schema?.components?.schemas?.Input?.properties ?? {};
  return { name, description: m.description, runs: m.run_count, input };
}

/**
 * Model comparison: animate some shots of an order's latest script again with another
 * image-to-video model, from the same keyframe and prompt. The order is not touched; the
 * clips land under tests/ in the media bucket. Poll with adminI2vResult.
 */
export async function adminI2vTest(body: { orderId?: unknown; idxs?: unknown; model?: unknown }) {
  const { orderId, idxs, model } = body;
  if (
    typeof orderId !== "string" ||
    typeof model !== "string" ||
    !/^[\w.-]+\/[\w.-]+$/.test(model) ||
    !Array.isArray(idxs) ||
    !idxs.length ||
    idxs.length > 6
  )
    throw new HttpError(400, "bad_request", "orderId, model and 1 to 6 idxs required");
  const { data: script } = await db
    .from("xmas_scripts")
    .select("id")
    .eq("order_id", orderId)
    .order("version", { ascending: false })
    .limit(1)
    .single();
  const { data: shots } = await db
    .from("xmas_shots")
    .select("idx, duration_s, camera, action, performance, keyframe_path")
    .eq("script_id", script!.id)
    .in("idx", idxs.map(Number));
  const out = [];
  for (const sh of shots ?? []) {
    const image = await signed(sh.keyframe_path as string, 6 * 3600);
    if (!image) continue;
    const duration = Math.round(Number(sh.duration_s));
    const p = await createPrediction(model, {
      image,
      prompt: motionPrompt(sh as unknown as ScriptShot),
      duration,
      resolution: "1080p",
    });
    out.push({ idx: sh.idx, duration, prediction: p.id });
  }
  return { model, predictions: out };
}

/** A test prediction's state; once done, its clip is saved under tests/ and signed. */
export async function adminI2vResult(id: unknown, name: unknown) {
  if (typeof id !== "string" || typeof name !== "string" || !/^[\w.-]+$/.test(name))
    throw new HttpError(400, "bad_request", "id and name required");
  const p = await getPrediction(id);
  if (p.status !== "succeeded") return { status: p.status, error: p.error };
  const url = outputUrl(p.output);
  if (!url) return { status: "no_output" };
  const res = await fetch(url);
  const path = `tests/${name}.mp4`;
  const { error } = await db.storage
    .from(MEDIA)
    .upload(path, new Uint8Array(await res.arrayBuffer()), {
      contentType: "video/mp4",
      upsert: true,
    });
  if (error) throw error;
  return {
    status: "succeeded",
    predictTime: p.metrics?.predict_time ?? null,
    url: await signed(path, 6 * 3600),
  };
}
