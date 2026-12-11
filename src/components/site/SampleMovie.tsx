import { useQuery } from "@tanstack/react-query";
import { Film } from "lucide-react";

import { api } from "@/lib/api";

/** The sample movie chosen in /aaravos. Shows a still poster until one is set. */
export function SampleMovie({
  fallbackPoster,
  still,
  className = "",
}: {
  fallbackPoster?: string;
  /** A landscape still to show before playing, in place of the (portrait) movie poster. */
  still?: string;
  className?: string;
}) {
  const q = useQuery({ queryKey: ["sample"], queryFn: api.sample, staleTime: 3600_000 });
  const s = q.data;
  if (s?.video || s?.videoHd)
    return (
      <video
        controls
        playsInline
        preload="metadata"
        poster={still ?? s.poster ?? fallbackPoster}
        src={s.video ?? s.videoHd ?? undefined}
        className={`aspect-video w-full rounded-2xl bg-black object-cover shadow-2xl ${className}`}
      >
        <track kind="captions" />
      </video>
    );
  return (
    <div
      className={`relative grid aspect-video w-full place-items-center overflow-hidden rounded-2xl bg-navy-soft ${className}`}
    >
      {fallbackPoster ? (
        <img
          src={fallbackPoster}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-60"
        />
      ) : null}
      <span className="relative flex items-center gap-2 rounded-full bg-navy/80 px-4 py-2 text-sm text-cream">
        <Film className="size-4" aria-hidden /> Sample movie coming soon
      </span>
    </div>
  );
}
