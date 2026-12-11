// Cookie consent. Only essential storage runs until the visitor says yes: analytics and ad
// pixels must check `consent.allows(...)` before loading, and listen for changes.
export type ConsentChoice = { analytics: boolean; ads: boolean; at: string };

const KEY = "xmas_consent";
const EVENT = "xmas-consent";

export const consent = {
  get(): ConsentChoice | null {
    if (typeof localStorage === "undefined") return null;
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null") as ConsentChoice | null;
    } catch {
      return null;
    }
  },
  set(c: Omit<ConsentChoice, "at">) {
    localStorage.setItem(KEY, JSON.stringify({ ...c, at: new Date().toISOString() }));
    window.dispatchEvent(new Event(EVENT));
  },
  allows(kind: "analytics" | "ads") {
    return consent.get()?.[kind] === true;
  },
  /** Re-open the banner (footer "Cookie settings"). */
  reopen() {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: "open" }));
  },
  subscribe(fn: (open: boolean) => void) {
    const h = (e: Event) => fn(e instanceof CustomEvent && e.detail === "open");
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  },
};
