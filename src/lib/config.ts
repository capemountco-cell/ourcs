// Own variable names: Lovable Cloud (enabled but unused) may set VITE_SUPABASE_* at build time,
// and this app must always talk to fillsign.
// Public configuration. The publishable key is meant for browsers; every write
// goes through the xmas-api edge function, which holds the service role.
export const SUPABASE_URL =
  (import.meta.env["VITE_XMAS_SUPABASE_URL"] as string | undefined) ??
  "https://qxicmbqqyedtggaowvrr.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env["VITE_XMAS_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ??
  "sb_publishable_2DraoIRP7pOVEWa6syJeFQ_iA6qyw5M";
export const API_URL = `${SUPABASE_URL}/functions/v1/xmas-api`;
/** Cloudflare Turnstile site key (public). Empty: no challenge before generation. */
export const TURNSTILE_SITE_KEY =
  (import.meta.env["VITE_TURNSTILE_SITE_KEY"] as string | undefined) ?? "";
