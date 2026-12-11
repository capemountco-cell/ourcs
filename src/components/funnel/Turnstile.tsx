import { useEffect, useRef, useState } from "react";

import { TURNSTILE_SITE_KEY } from "@/lib/config";

type TurnstileApi = {
  render: (
    el: HTMLElement,
    o: { sitekey: string; callback: (t: string) => void; "error-callback"?: () => void },
  ) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"));
    s.onerror = () => reject(new Error("turnstile"));
    document.head.appendChild(s);
  });
}

/** Cloudflare Turnstile check, shown only when VITE_TURNSTILE_SITE_KEY is set. */
export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let id: string | undefined;
    let api: TurnstileApi | undefined;
    loadScript()
      .then((t) => {
        api = t;
        if (el.current)
          id = t.render(el.current, {
            sitekey: TURNSTILE_SITE_KEY,
            callback: onToken,
            "error-callback": () => setFailed(true),
          });
      })
      .catch(() => setFailed(true));
    return () => {
      if (id && api) api.remove(id);
    };
  }, [onToken]);
  return (
    <div className="grid min-h-40 place-items-center">
      <div ref={el} />
      {failed ? (
        <p role="alert" className="text-destructive">
          The security check didn't load. Please refresh the page.
        </p>
      ) : null}
    </div>
  );
}
