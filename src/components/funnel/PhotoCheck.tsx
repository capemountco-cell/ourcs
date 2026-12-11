import { AlertCircle, Check, X } from "lucide-react";

import { issueCopy, type PhotoIssue } from "@/lib/ai/photo-check";

/** Per-slot result of the photo check. */
export type SlotCheck = { state: "checking" } | { state: "done"; issue: PhotoIssue | null };

/** "What makes a great photo", with drawn examples so no real faces are needed. */
export function PhotoTips() {
  return (
    <section
      aria-labelledby="photo-tips"
      className="space-y-3 rounded-2xl border border-line bg-paper p-4"
    >
      <h2 id="photo-tips" className="font-semibold">
        What makes a great photo
      </h2>
      <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-4">
        <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-evergreen/15">
          <svg viewBox="0 0 90 120" className="size-full" aria-hidden>
            <circle cx="45" cy="48" r="20" className="fill-evergreen/85" />
            <path d="M12 120c2-26 16-38 33-38s31 12 33 38z" className="fill-evergreen/85" />
          </svg>
          <span className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-evergreen">
            <Check className="size-4 text-white" strokeWidth={3} aria-hidden />
          </span>
        </div>
        <ul className="space-y-1.5 text-[15px] leading-snug">
          <li>
            <strong>Just one person</strong>, on their own
          </li>
          <li>
            <strong>Face close up</strong>, head and shoulders
          </li>
          <li>
            <strong>Looking at the camera</strong>, no sunglasses
          </li>
          <li>
            <strong>Bright and sharp</strong>, daylight is best
          </li>
        </ul>
      </div>
      <h3 className="text-sm font-semibold text-ink-soft">
        These make the characters look less like them
      </h3>
      <div className="grid grid-cols-4 gap-2">
        {BAD.map((b) => (
          <figure key={b.label} className="space-y-1.5">
            <div
              className={`relative aspect-[3/4] overflow-hidden rounded-lg ${b.dark ? "bg-[#5c5548]" : "bg-cream-deep"}`}
            >
              {b.svg}
              <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-[#9a4a12]">
                <X className="size-3 text-white" strokeWidth={3.5} aria-hidden />
              </span>
            </div>
            <figcaption className="text-center text-xs leading-tight text-ink-soft">
              {b.label}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

const fig = "fill-[#8a7f6c]";
const BAD = [
  {
    label: "Group photo",
    svg: (
      <svg viewBox="0 0 60 80" className="size-full" aria-hidden>
        <circle cx="18" cy="34" r="8" className={fig} />
        <path d="M4 80c1-15 6-22 14-22s13 7 14 22z" className={fig} />
        <circle cx="42" cy="32" r="8" className={fig} />
        <path d="M28 80c1-15 6-22 14-22s13 7 14 22z" className={fig} />
      </svg>
    ),
  },
  {
    label: "Too far away",
    svg: (
      <svg viewBox="0 0 60 80" className="size-full" aria-hidden>
        <path d="M0 62h60v18H0z" className="fill-[#d9ccb4]" />
        <circle cx="30" cy="48" r="4" className={fig} />
        <path d="M24 64c0-7 3-11 6-11s6 4 6 11z" className={fig} />
      </svg>
    ),
  },
  {
    label: "Sunglasses or hat",
    svg: (
      <svg viewBox="0 0 60 80" className="size-full" aria-hidden>
        <circle cx="30" cy="34" r="13" className={fig} />
        <rect x="17" y="29" width="11" height="7" rx="3" className="fill-ink" />
        <rect x="32" y="29" width="11" height="7" rx="3" className="fill-ink" />
        <path d="M8 80c1-17 10-25 22-25s21 8 22 25z" className={fig} />
      </svg>
    ),
  },
  {
    label: "Dark or blurry",
    dark: true,
    svg: (
      <svg viewBox="0 0 60 80" className="size-full blur-[1.5px]" aria-hidden>
        <circle cx="30" cy="34" r="13" className="fill-[#3e392f]" />
        <path d="M8 80c1-17 10-25 22-25s21 8 22 25z" className="fill-[#3e392f]" />
      </svg>
    ),
  },
];

/** Badge over a slot's preview. */
export function CheckBadge({
  check,
  accepted,
}: {
  check: SlotCheck | undefined;
  accepted: boolean;
}) {
  if (!check || check.state !== "done") return null;
  if (!check.issue)
    return (
      <span className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1 rounded-full bg-evergreen py-1 text-xs font-semibold text-white">
        <Check className="size-3" strokeWidth={3.5} aria-hidden />
        Great photo
      </span>
    );
  if (accepted) return null;
  return (
    <span className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-center gap-1 rounded-full bg-[#9a4a12] py-1 text-xs font-semibold text-white">
      <AlertCircle className="size-3" strokeWidth={3} aria-hidden />
      Check this
    </span>
  );
}

/** One warning: what's wrong, and the two ways forward. */
export function CheckWarning({
  issue,
  label,
  onReplace,
  onAccept,
}: {
  issue: PhotoIssue;
  label: string;
  onReplace: () => void;
  onAccept: () => void;
}) {
  const { title, body } = issueCopy(issue, label);
  return (
    <section
      role="status"
      className="space-y-3 rounded-2xl border border-[#ecc9a0] bg-[#fdf1e2] p-4"
    >
      <div className="flex items-start gap-2.5">
        <span className="grid size-7 flex-none place-items-center rounded-full bg-[#9a4a12]">
          <AlertCircle className="size-4 text-white" strokeWidth={3} aria-hidden />
        </span>
        <div className="space-y-1">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-[15px] leading-snug text-ink/85">{body}</p>
        </div>
      </div>
      <div className="flex gap-2.5 pl-9">
        <button
          type="button"
          onClick={onReplace}
          className="min-h-11 flex-1 rounded-xl bg-evergreen px-3 font-semibold text-white"
        >
          Choose another photo
        </button>
        <button
          type="button"
          onClick={onAccept}
          className="min-h-11 rounded-xl border-[1.5px] border-[#8a5a2b] px-3.5 font-semibold text-[#5c3410]"
        >
          Use anyway
        </button>
      </div>
    </section>
  );
}
