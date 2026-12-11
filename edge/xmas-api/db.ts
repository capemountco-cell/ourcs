// Shared service-role client and bucket names for the xmas-api function.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const env = (k: string) => Deno.env.get(k) ?? undefined;
export const db: SupabaseClient = createClient(
  env("SUPABASE_URL")!,
  env("SUPABASE_SERVICE_ROLE_KEY")!,
  {
    auth: { persistSession: false },
  },
);
export const UPLOADS = "xmas-uploads";
export const MEDIA = "xmas-media";
/** "openai" (default) or "mock" (stage 2 timeline, no model calls). */
export const MODE = env("XMAS_GENERATION_MODE") ?? "openai";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
