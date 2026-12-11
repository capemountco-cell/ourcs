// Preview page data, checkout, order pages and the Stripe webhook.
//
// Link-only: the preview token (/p/[token]) and the order token (/o/[token]) in the
// URL are the keys. No email is sent; Stripe's buyer email is kept for admin/refunds.

import { castOf, displayName, posterTitle } from "../../src/lib/ai/brief";
import type {
  CheckoutRequest,
  CheckoutResponse,
  OrderStatus,
  OrderView,
  PreviewView,
  ReviewView,
} from "../../src/lib/api-types";
import { branchOf, kidsCount } from "../../src/lib/funnel/answers";
import type { Answers } from "../../src/lib/funnel/types";
import { CURRENCY, isLength, orderDeadline, quote, type Quote } from "../../src/lib/pricing";
import { BRAND_NAME } from "../../src/lib/brand";
import { db, env, HttpError, MEDIA, MODE } from "./db";
import { realStatus } from "./jobs";
import { stripe, siteOrigin, verifyWebhook, type Charge, type CheckoutSession } from "./stripe";

const TOKEN_RE = /^[0-9a-f]{32}$/;

type DraftRow = {
  id: string;
  answers: Answers;
  preview_token: string;
  length: "90s" | "120s" | "180s" | null;
};

async function draftByToken(token: unknown): Promise<DraftRow> {
  if (typeof token !== "string" || !TOKEN_RE.test(token))
    throw new HttpError(404, "not_found", "This preview link isn't valid.");
  const { data } = await db
    .from("xmas_drafts")
    .select("id, answers, preview_token, length")
    .eq("preview_token", token)
    .maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "This preview link isn't valid.");
  return data as DraftRow;
}

const isKids = (answers: Answers) => branchOf(answers) !== "partner";

// ----------------------------------------------------------------------------- preview

export async function preview(token: unknown): Promise<PreviewView> {
  const d = await draftByToken(token);
  const branch = branchOf(d.answers);
  if (!branch) throw new HttpError(409, "not_ready", "This preview isn't ready yet.");

  // realStatus also keeps any unfinished drawing moving (the job pump runs on reads).
  const [gen, { data: story }, { data: order }, { data: reviews }] = await Promise.all([
    MODE === "mock" ? null : realStatus(d.id),
    db
      .from("xmas_stories")
      .select("tagline, synopsis, chapters")
      .eq("draft_id", d.id)
      .maybeSingle(),
    db.from("xmas_orders").select("order_token, status").eq("draft_id", d.id).maybeSingle(),
    db
      .from("xmas_reviews")
      .select(
        "author_name, relation_label, rating, title, body, verified, published_at, image_path",
      )
      .eq("status", "approved")
      .not("published_at", "is", null)
      .order("published_at", { ascending: false })
      .limit(6),
  ]);

  const reviewImages = new Map<string, string>();
  const imgPaths = (reviews ?? []).map((r) => r.image_path).filter(Boolean) as string[];
  if (imgPaths.length) {
    const { data } = await db.storage.from(MEDIA).createSignedUrls(imgPaths, 3600);
    data?.forEach((s) => s.path && s.signedUrl && reviewImages.set(s.path, s.signedUrl));
  }

  const cast = castOf(d.answers);
  const chapters = ((story?.chapters ?? []) as { title: string; quote: string }[]).map((c) => ({
    title: c.title,
    quote: c.quote,
  }));

  return {
    branch,
    names: cast.filter((c) => c.kind === "human").map((c) => displayName(d.answers, c.person)),
    title: gen?.poster?.title ?? posterTitle(d.answers),
    tagline: gen?.poster?.tagline ?? story?.tagline ?? "",
    synopsis: story?.synopsis ?? null,
    chapters,
    poster: gen?.poster?.image ?? null,
    characters: (gen?.characters ?? []).map((c) => ({
      name: c.name,
      kind: c.kind,
      image: c.image,
    })),
    length: d.length,
    kids: isKids(d.answers),
    extraKids: kidsCount(d.answers),
    deadline: orderDeadline(env("ORDER_DEADLINE")).toISOString(),
    reviews: (reviews ?? []).map((r): ReviewView => ({
      author: r.author_name,
      relation: r.relation_label,
      rating: r.rating,
      title: r.title,
      body: r.body,
      verified: r.verified,
      date: r.published_at,
      image: r.image_path ? (reviewImages.get(r.image_path) ?? null) : null,
    })),
    order: order ? { token: order.order_token, status: order.status as OrderStatus } : null,
  };
}

// ----------------------------------------------------------------------------- checkout

export async function checkout(req: Request, body: CheckoutRequest): Promise<CheckoutResponse> {
  const d = await draftByToken(body?.token);
  if (!isLength(body?.length)) throw new HttpError(400, "bad_request", "Choose a movie length.");

  // Nothing to sell until the poster and characters exist.
  if (MODE !== "mock") {
    const gen = await realStatus(d.id);
    const ready =
      gen.poster?.status === "succeeded" &&
      gen.characters.length > 0 &&
      gen.characters.every((c) => c.status === "succeeded");
    if (!ready)
      throw new HttpError(409, "not_ready", "Your poster is still being drawn. One moment.");
  }

  const q = quote({
    length: body.length,
    addons: body.addons,
    extraKids: kidsCount(d.answers),
    kids: isKids(d.answers),
  });

  const { data: existing } = await db
    .from("xmas_orders")
    .select("id, order_token, status, stripe_checkout_session_id")
    .eq("draft_id", d.id)
    .maybeSingle();
  if (existing && existing.status !== "pending_payment")
    throw new HttpError(409, "already_ordered", "This movie has already been ordered.");

  const fields = {
    draft_id: d.id,
    status: "pending_payment",
    length: q.length,
    addons: q.deliverables,
    extra_kids: q.extraKids,
    line_items: q.items,
    amount_cents: q.totalCents,
    currency: CURRENCY,
  };
  const { data: order, error } = existing
    ? await db
        .from("xmas_orders")
        .update(fields)
        .eq("id", existing.id)
        .eq("status", "pending_payment")
        .select("id, order_token")
        .single()
    : await db.from("xmas_orders").insert(fields).select("id, order_token").single();
  if (error || !order) throw error ?? new Error("order not saved");

  // A basket changed since the last attempt: close the old session so it can't be paid too.
  if (existing?.stripe_checkout_session_id) {
    await stripe(
      "POST",
      `/checkout/sessions/${existing.stripe_checkout_session_id}/expire`,
      {},
    ).catch(() => undefined);
  }

  const origin = siteOrigin(req);
  const session = await stripe<CheckoutSession>("POST", "/checkout/sessions", {
    mode: "payment",
    client_reference_id: order.id,
    metadata: { order_id: order.id, app: "xmas" },
    payment_intent_data: {
      metadata: { order_id: order.id, app: "xmas" },
      description: `${BRAND_NAME}: ${posterTitle(d.answers)}`,
    },
    line_items: q.items.map((i) => ({
      quantity: i.qty,
      price_data: {
        currency: CURRENCY,
        unit_amount: i.unitCents,
        product_data: { name: i.label },
      },
    })),
    success_url: `${origin}/o/${order.order_token}?paid=1`,
    cancel_url: `${origin}/p/${d.preview_token}`,
  });
  if (!session.url) throw new HttpError(502, "payment_error", "Checkout could not start.");
  console.log("checkout", order.id, session.id, `livemode=${session.livemode}`, q.totalCents);

  await Promise.all([
    db.from("xmas_orders").update({ stripe_checkout_session_id: session.id }).eq("id", order.id),
    db.from("xmas_drafts").update({ length: q.length }).eq("id", d.id),
  ]);
  return { url: session.url };
}

// ----------------------------------------------------------------------------- payment events

type OrderRow = {
  id: string;
  draft_id: string;
  order_token: string;
  status: OrderStatus;
  length: Quote["length"];
  line_items: Quote["items"];
  amount_cents: number;
  currency: string;
  stripe_checkout_session_id: string | null;
  paid_at: string | null;
};

const ORDER_COLS =
  "id, draft_id, order_token, status, length, line_items, amount_cents, currency, stripe_checkout_session_id, paid_at";

/** Marks the order paid once Stripe says the session is paid for the amount we asked. */
async function markPaid(s: CheckoutSession): Promise<boolean> {
  if (s.payment_status !== "paid") return false;
  const orderId = s.metadata?.["order_id"] ?? s.client_reference_id;
  if (!orderId) return false;
  const { data: o } = await db
    .from("xmas_orders")
    .select(ORDER_COLS)
    .eq("id", orderId)
    .maybeSingle();
  const order = o as OrderRow | null;
  if (!order) {
    console.warn("paid session without order", s.id);
    return false;
  }
  if (order.status !== "pending_payment") return true; // already handled
  if (s.amount_total !== order.amount_cents || s.currency !== order.currency) {
    console.error("amount mismatch", order.id, s.amount_total, order.amount_cents);
    return false;
  }
  const { data: updated } = await db
    .from("xmas_orders")
    .update({
      status: "paid",
      paid_at: new Date().toISOString(),
      stripe_checkout_session_id: s.id,
      stripe_payment_intent_id: s.payment_intent,
      email: s.customer_details?.email?.toLowerCase() ?? null,
    })
    .eq("id", order.id)
    .eq("status", "pending_payment")
    .select("id");
  if (updated?.length) {
    await db.from("xmas_drafts").update({ status: "ordered" }).eq("id", order.draft_id);
    console.log("paid", order.id, s.id, `livemode=${s.livemode}`);
    // Stage 5 starts the script job here.
  }
  return true;
}

export async function webhook(req: Request): Promise<Response> {
  const raw = await req.text();
  let event;
  try {
    event = await verifyWebhook(raw, req.headers.get("stripe-signature"));
  } catch (e) {
    console.warn("webhook rejected", e instanceof Error ? e.message : e);
    return new Response("bad signature", { status: 400 });
  }
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = obj as CheckoutSession;
      if (s.metadata?.["app"] !== "xmas") break; // the Stripe account is shared with other apps
      await markPaid(s);
      break;
    }
    case "checkout.session.async_payment_failed": {
      const s = obj as CheckoutSession;
      if (s.metadata?.["app"] !== "xmas") break;
      // Back to unpaid: the buyer can start checkout again from the preview.
      await db
        .from("xmas_orders")
        .update({ stripe_checkout_session_id: null })
        .eq("stripe_checkout_session_id", s.id)
        .eq("status", "pending_payment");
      break;
    }
    case "charge.refunded": {
      const c = obj as Charge;
      if (!c.payment_intent || c.amount_refunded < c.amount) break; // partial refunds keep the order
      await db
        .from("xmas_orders")
        .update({ status: "refunded", refunded_at: new Date().toISOString() })
        .eq("stripe_payment_intent_id", c.payment_intent);
      break;
    }
  }
  return new Response(JSON.stringify({ received: true }), {
    headers: { "content-type": "application/json" },
  });
}

// ----------------------------------------------------------------------------- order page

export async function orderView(token: unknown): Promise<OrderView> {
  if (typeof token !== "string" || !TOKEN_RE.test(token))
    throw new HttpError(404, "not_found", "This order link isn't valid.");
  const { data: o } = await db
    .from("xmas_orders")
    .select(ORDER_COLS)
    .eq("order_token", token)
    .maybeSingle();
  let order = o as OrderRow | null;
  if (!order) throw new HttpError(404, "not_found", "This order link isn't valid.");

  // Back from Stripe before the webhook? Ask Stripe directly so the page is right at once.
  if (order.status === "pending_payment" && order.stripe_checkout_session_id) {
    const s = await stripe<CheckoutSession>(
      "GET",
      `/checkout/sessions/${order.stripe_checkout_session_id}`,
    ).catch(() => null);
    if (s && (await markPaid(s))) {
      const { data } = await db.from("xmas_orders").select(ORDER_COLS).eq("id", order.id).single();
      order = data as OrderRow;
    }
  }

  const [{ data: draft }, { data: poster }] = await Promise.all([
    db.from("xmas_drafts").select("preview_token, answers").eq("id", order.draft_id).single(),
    db
      .from("xmas_posters")
      .select("title, image_path")
      .eq("draft_id", order.draft_id)
      .maybeSingle(),
  ]);
  let posterUrl: string | null = null;
  if (poster?.image_path && !poster.image_path.startsWith("mock:")) {
    const { data } = await db.storage.from(MEDIA).createSignedUrl(poster.image_path, 3600);
    posterUrl = data?.signedUrl ?? null;
  }
  return {
    status: order.status,
    title: poster?.title ?? posterTitle(draft?.answers ?? {}),
    poster: posterUrl,
    previewToken: draft?.preview_token ?? "",
    length: order.length,
    items: order.line_items.map((i) => ({ label: i.label, unitCents: i.unitCents, qty: i.qty })),
    totalCents: order.amount_cents,
    paidAt: order.paid_at,
  };
}
