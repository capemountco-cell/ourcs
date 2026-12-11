// Who may claim renders: the render worker, proven either by the XMAS_WORKER_KEY secret
// (local runs) or by a GitHub Actions OIDC token from this repository's render workflow,
// so the GitHub worker needs no stored secret at all.

import { env, HttpError } from "./db";

const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "xmas-render";
const REPO = "capemountco-cell/ourcs";
const WORKFLOW = `${REPO}/.github/workflows/render.yml@`;

type Jwk = JsonWebKey & { kid?: string };
let jwks: { keys: Jwk[]; at: number } | null = null;

async function keys(): Promise<Jwk[]> {
  if (jwks && Date.now() - jwks.at < 3600_000) return jwks.keys;
  const res = await fetch(`${ISSUER}/.well-known/jwks`);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  jwks = { keys: ((await res.json()) as { keys: Jwk[] }).keys, at: Date.now() };
  return jwks.keys;
}

const b64url = (s: string) =>
  Uint8Array.from(
    atob(
      s
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(s.length / 4) * 4, "="),
    ),
    (c) => c.charCodeAt(0),
  );

async function verifyGithub(token: string): Promise<boolean> {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return false;
  const header = JSON.parse(new TextDecoder().decode(b64url(h))) as { kid?: string; alg?: string };
  if (header.alg !== "RS256") return false;
  const jwk = (await keys()).find((k) => k.kid === header.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey(
    "jwk",
    { ...jwk, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64url(s),
    new TextEncoder().encode(`${h}.${p}`),
  );
  if (!ok) return false;
  const c = JSON.parse(new TextDecoder().decode(b64url(p))) as Record<string, unknown>;
  const t = Date.now() / 1000;
  return (
    c["iss"] === ISSUER &&
    c["aud"] === AUDIENCE &&
    c["repository"] === REPO &&
    typeof c["workflow_ref"] === "string" &&
    c["workflow_ref"].startsWith(WORKFLOW) &&
    typeof c["exp"] === "number" &&
    c["exp"] > t &&
    (typeof c["nbf"] !== "number" || c["nbf"] <= t + 60)
  );
}

export async function requireWorker(req: Request) {
  const key = req.headers.get("x-worker-key");
  const secret = env("XMAS_WORKER_KEY");
  if (key && secret && key === secret) return;
  const auth = req.headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ") && (await verifyGithub(auth.slice(7)).catch(() => false))) return;
  throw new HttpError(401, "unauthorized", "Worker only");
}

export function requireKey(req: Request, header: string, secretName: string) {
  const v = req.headers.get(header);
  const secret = env(secretName);
  if (!v || !secret || v !== secret) throw new HttpError(401, "unauthorized", "Not allowed");
}
