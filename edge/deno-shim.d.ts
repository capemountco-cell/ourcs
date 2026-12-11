// Minimal Deno globals for typechecking the edge function with tsc (edge/tsconfig.json).
declare namespace Deno {
  const env: { get(key: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}

/** Supabase Edge Runtime: keep the isolate alive for background work after the response. */
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
