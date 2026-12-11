import { AlertCircle, Check, X } from "lucide-react";

import { issueCopy, type PhotoIssue } from "@/lib/ai/photo-check";

/** Per-slot result of the photo check. */
export type SlotCheck = { state: "checking" } | { state: "done"; issue: PhotoIssue | null };

/** "What makes a great photo", with example photos of fictional people (generated art). */
export function PhotoTips() {
  return (
    <section
      aria-labelledby="photo-tips"
      className="space-y-3 rounded-2xl border border-line bg-paper p-4"
    >
      <h2 id="photo-tips" className="font-semibold">
        What makes a great photo
      </h2>
      <div className="grid grid-cols-[104px_minmax(0,1fr)] items-center gap-4">
        <div className="relative aspect-[3/4] overflow-hidden rounded-xl ring-3 ring-evergreen">
          <img
            src="/examples/tips/good.webp"
            alt="A good photo: one woman, close up, smiling at the camera in daylight"
            width={480}
            height={640}
            loading="lazy"
            className="size-full object-cover"
          />
          <span className="absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-evergreen ring-2 ring-white">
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
            <div className="relative aspect-[3/4] overflow-hidden rounded-lg bg-cream-deep">
              <img
                src={`/examples/tips/${b.file}.webp`}
                alt={b.alt}
                width={480}
                height={640}
                loading="lazy"
                className="size-full object-cover"
              />
              <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-[#9a4a12] ring-[1.5px] ring-white">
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

const BAD = [
  { label: "Group photo", file: "group", alt: "Four friends squeezed together at a table" },
  { label: "Too far away", file: "far", alt: "A person tiny in the distance on a beach" },
  { label: "Sunglasses or hat", file: "sunglasses", alt: "A man in sunglasses and a wide hat" },
  { label: "Dark or blurry", file: "dark", alt: "A dark, blurry party photo" },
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
