import { useEffect, useState } from "react";

import { consent } from "@/lib/consent";

/** Non-essential cookies stay off unless the visitor turns them on. */
export function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [ads, setAds] = useState(false);

  useEffect(() => {
    const c = consent.get();
    if (!c) setOpen(true);
    else {
      setAnalytics(c.analytics);
      setAds(c.ads);
    }
    return consent.subscribe((reopen) => {
      if (reopen) {
        setCustom(true);
        setOpen(true);
      }
    });
  }, []);

  if (!open) return null;
  const save = (a: boolean, d: boolean) => {
    consent.set({ analytics: a, ads: d });
    setOpen(false);
  };
  return (
    <div
      role="dialog"
      aria-label="Cookie settings"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-lg rounded-2xl bg-paper p-4 text-ink shadow-2xl ring-1 ring-line sm:p-5"
    >
      <p className="font-semibold">Cookies</p>
      <p className="mt-1 text-sm text-ink-soft">
        We use essential storage to keep your draft and order working. With your permission we'd
        also measure visits and ads. You can change this any time under "Cookie settings".
      </p>
      {custom ? (
        <div className="mt-3 space-y-2 text-sm">
          <label className="flex items-center gap-2 text-ink-soft">
            <input type="checkbox" checked disabled /> Essential (always on)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
            />{" "}
            Analytics
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={ads} onChange={(e) => setAds(e.target.checked)} />{" "}
            Advertising
          </label>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => save(false, false)}
          className="min-h-tap flex-1 rounded-xl border-2 border-line px-3 font-semibold whitespace-nowrap"
        >
          Decline
        </button>
        {custom ? (
          <button
            onClick={() => save(analytics, ads)}
            className="min-h-tap flex-1 rounded-xl border-2 border-evergreen px-3 font-semibold whitespace-nowrap text-evergreen"
          >
            Save choices
          </button>
        ) : (
          <button
            onClick={() => setCustom(true)}
            className="min-h-tap flex-1 rounded-xl border-2 border-line px-3 font-semibold whitespace-nowrap"
          >
            Choose
          </button>
        )}
        <button
          onClick={() => save(true, true)}
          className="min-h-tap flex-1 rounded-xl bg-evergreen px-3 font-semibold whitespace-nowrap text-cream"
        >
          Accept all
        </button>
      </div>
    </div>
  );
}
