// Browser client for the xmas-api edge function.
import type { ScreenInput } from "./funnel/apply";
import type {
  ApiError,
  CheckoutResponse,
  OrderView,
  PreviewView,
  DraftState,
  GenerationStatus,
  InitResponse,
  UploadUrlResponse,
} from "./api-types";
import { API_URL, SUPABASE_PUBLISHABLE_KEY } from "./config";

const KEY_STORAGE = "xmas_draft_key";

export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const draftKey = {
  get: () => (typeof localStorage === "undefined" ? null : localStorage.getItem(KEY_STORAGE)),
  set: (k: string) => localStorage.setItem(KEY_STORAGE, k),
  clear: () => localStorage.removeItem(KEY_STORAGE),
};

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { apikey: SUPABASE_PUBLISHABLE_KEY };
  const key = draftKey.get();
  if (key) headers["x-draft-key"] = key;
  if (body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch {
    throw new ApiFailure(0, "network", "No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & Partial<ApiError>;
  if (!res.ok)
    throw new ApiFailure(
      res.status,
      data.error ?? "error",
      data.message ?? "Something went wrong.",
    );
  return data;
}

export const api = {
  async init(): Promise<DraftState> {
    const r = await call<InitResponse>("POST", "/draft", {});
    if (r.draftKey) draftKey.set(r.draftKey);
    return r;
  },
  answer: (node: string, input: ScreenInput) =>
    call<DraftState>("POST", "/answer", { node, input }),
  uploadUrl: (person: string, contentType: string, purpose: "source" | "adjust") =>
    call<UploadUrlResponse>("POST", "/upload-url", { person, contentType, purpose }),
  startGeneration: (turnstileToken?: string) =>
    call<GenerationStatus>("POST", "/generate/start", turnstileToken ? { turnstileToken } : {}),
  retry: (step: "story" | "characters" | "poster", person?: string) =>
    call<GenerationStatus>("POST", "/generate/retry", person ? { step, person } : { step }),
  startPoster: () => call<GenerationStatus>("POST", "/generate/poster", {}),
  status: () => call<GenerationStatus>("GET", "/generate/status"),
  adjust: (person: string, paths: string[]) =>
    call<GenerationStatus>("POST", "/adjust", { person, paths }),
  length: (length: string) => call<DraftState>("POST", "/length", { length }),
  preview: (token: string) =>
    call<PreviewView>("GET", `/preview?token=${encodeURIComponent(token)}`),
  checkout: (token: string, length: string, addons: string[]) =>
    call<CheckoutResponse>("POST", "/checkout", { token, length, addons }),
  order: (token: string) => call<OrderView>("GET", `/order?token=${encodeURIComponent(token)}`),
};

/** Shrink and re-encode a photo in the browser (also drops EXIF/GPS), then PUT it to storage. */
export async function uploadPhoto(
  file: File,
  person: string,
  purpose: "source" | "adjust",
): Promise<string> {
  const blob = await downscale(file).catch(() => file);
  const type = blob.type || "image/jpeg";
  const { path, signedUrl } = await api.uploadUrl(person, type, purpose);
  const res = await fetch(signedUrl, {
    method: "PUT",
    headers: { "content-type": type },
    body: blob,
  });
  if (!res.ok)
    throw new ApiFailure(res.status, "upload_failed", "The photo didn't upload. Please try again.");
  return path;
}

async function downscale(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.88),
  );
}
