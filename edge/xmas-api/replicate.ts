// Replicate predictions over REST. Official models are run by name
// (POST /v1/models/{owner}/{name}/predictions). Completion arrives by webhook, and the
// order pump also polls, so a lost webhook only delays a step.

import { env } from "./db";

const API = "https://api.replicate.com/v1";

/**
 * Rate limited (429) or out of credit (402). Not the job's fault: the pump requeues it
 * without spending an attempt, so production simply resumes once Replicate accepts again.
 */
export class Throttled extends Error {}

export type Prediction = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output: unknown;
  error: string | null;
  metrics?: { predict_time?: number };
};

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const token = env("REPLICATE_API_TOKEN");
  if (!token) throw new Error("REPLICATE_API_TOKEN is not set");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(60_000),
  });
  const j = (await res.json().catch(() => ({}))) as T & { detail?: string };
  if (!res.ok) {
    const msg = `replicate ${res.status}: ${j.detail ?? JSON.stringify(j).slice(0, 300)}`;
    if (res.status === 429 || res.status === 402) throw new Throttled(msg);
    throw new Error(msg);
  }
  return j;
}

export function createPrediction(model: string, input: Record<string, unknown>, webhook?: string) {
  return call<Prediction>("POST", `/models/${model}/predictions`, {
    input,
    ...(webhook ? { webhook, webhook_events_filter: ["completed"] } : {}),
  });
}

export const getPrediction = (id: string) => call<Prediction>("GET", `/predictions/${id}`);

/** First URL in a prediction output (string, array or object with a url). */
export function outputUrl(output: unknown): string | null {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) return outputUrl(output[0]);
  if (output && typeof output === "object" && "url" in output)
    return String((output as { url: unknown }).url);
  return null;
}

export type ModelInfo = {
  description?: string;
  run_count?: number;
  latest_version?: {
    openapi_schema?: { components?: { schemas?: { Input?: { properties?: unknown } } } };
  };
};

export const getModel = (name: string) => call<ModelInfo>("GET", `/models/${name}`);
