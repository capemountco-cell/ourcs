// Stripe over plain REST (no SDK): Checkout Sessions in payment mode, and webhook
// signature checks. Keys live in the fillsign project's Supabase secrets: STRIPE_SECRET_KEY
// (live, shared with other apps on the account), overridden by XMAS_STRIPE_SECRET_KEY when set
// (test mode). XMAS_STRIPE_WEBHOOK_SECRET signs this app's own webhook endpoint (made with
// POST /admin/stripe/webhook); STRIPE_WEBHOOK_SECRET is also accepted.

import { env, HttpError } from "./db";

const API = "https://api.stripe.com/v1";

/** Flatten nested params into Stripe's form encoding: a[b][0][c]=x. */
function form(params: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => form({ [i]: item }, key, out));
    else if (typeof v === "object") form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe<T>(
  method: "GET" | "POST",
  path: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const key = env("XMAS_STRIPE_SECRET_KEY") ?? env("STRIPE_SECRET_KEY");
  if (!key) throw new HttpError(503, "payments_off", "Payments are not set up yet.");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? form(params) : null,
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    console.error("stripe", method, path, res.status, json.error?.message);
    throw new HttpError(
      502,
      "payment_error",
      "We couldn't reach the payment provider. Please try again.",
    );
  }
  return json;
}

export type CheckoutSession = {
  id: string;
  url: string | null;
  livemode: boolean;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | null;
  client_reference_id: string | null;
  metadata: Record<string, string> | null;
  customer_details: { email: string | null } | null;
};

export type Charge = {
  id: string;
  payment_intent: string | null;
  amount: number;
  amount_refunded: number;
  refunded: boolean;
};

export type StripeEvent = { id: string; type: string; data: { object: unknown } };

const hex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

/**
 * Checks the Stripe-Signature header (HMAC-SHA256 over "t.payload", 5 minute tolerance)
 * against every configured endpoint secret, so a test and a live endpoint can share the URL.
 */
export async function verifyWebhook(raw: string, header: string | null): Promise<StripeEvent> {
  const secrets = [env("XMAS_STRIPE_WEBHOOK_SECRET"), env("STRIPE_WEBHOOK_SECRET")].filter(
    (s): s is string => !!s,
  );
  if (!secrets.length || !header) throw new HttpError(400, "bad_signature", "Missing signature");
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length) throw new HttpError(400, "bad_signature", "Malformed signature");
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300)
    throw new HttpError(400, "bad_signature", "Signature too old");
  for (const secret of secrets) {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const expected = hex(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)),
    );
    if (sigs.some((s) => same(s, expected))) return JSON.parse(raw) as StripeEvent;
  }
  throw new HttpError(400, "bad_signature", "Signature mismatch");
}

/**
 * Where Stripe sends the buyer back to. Only our own hosts: the domain, this project's
 * Lovable hosts and local dev. Anything else falls back to the domain.
 */
const SITE = "https://ourchristmasstory.org";
const ALLOWED = [
  /^https:\/\/(www\.)?ourchristmasstory\.org$/,
  /^https:\/\/ourcs\.lovable\.app$/,
  /^https:\/\/id-preview--cb559cf1-3c3d-4a44-89e7-465750a91d39\.lovable\.app$/,
  /^https:\/\/cb559cf1-3c3d-4a44-89e7-465750a91d39\.lovableproject\.com$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
export function siteOrigin(req: Request): string {
  const o = req.headers.get("origin") ?? "";
  return ALLOWED.some((r) => r.test(o)) ? o : SITE;
}
