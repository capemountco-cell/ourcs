// Timeline of the finished movie, worked out before any ffmpeg runs so it can be tested:
//   title card → shots (chapter by chapter) → the letter (if bought) → end credits.
// A shot lasts as long as its clip, or longer when its narration needs the time (the last
// frame is held). With a beat grid from the score, every cut is moved to the nearest beat
// (trimming the clip a little or holding its last frame a little). Narration starts a beat
// after its shot; the score runs under the story and ducks under every line; the song (if
// bought) plays under the credits.

import { type BeatGrid, snap } from "./beats";

export type ShotIn = {
  idx: number;
  chapter: number;
  /** Seconds of the animated clip, or null when only the still exists. */
  clipSeconds: number | null;
  /** Seconds of the narration audio, or null. */
  narrationSeconds: number | null;
  /** Seconds the script asked for (used when the clip is missing). */
  plannedSeconds?: number;
};

export type Segment =
  | { kind: "title"; start: number; seconds: number }
  | {
      kind: "shot";
      idx: number;
      chapter: number;
      start: number;
      seconds: number;
      /** First shot of its chapter: show the chapter title, fade in. */
      chapterStart: boolean;
      /** Last shot of its chapter: fade out. */
      chapterEnd: boolean;
      narrationAt: number | null;
    }
  | { kind: "letter"; start: number; seconds: number; audioAt: number | null }
  | { kind: "credits"; start: number; seconds: number };

export type Plan = {
  segments: Segment[];
  total: number;
  /** Where the story ends and the credits begin. */
  creditsAt: number;
};

export const TITLE_SECONDS = 6;
export const NARRATION_LEAD = 0.4;
export const NARRATION_TAIL = 0.6;
export const FADE = 0.5;

const round = (n: number) => Math.round(n * 1000) / 1000;

export function plan(o: {
  shots: ShotIn[];
  shotSeconds: number;
  letter: { text: string; audioSeconds: number | null } | null;
  songSeconds: number | null;
  beats?: BeatGrid | null;
}): Plan {
  const segments: Segment[] = [];
  let t = 0;
  segments.push({ kind: "title", start: 0, seconds: TITLE_SECONDS });
  t += TITLE_SECONDS;
  const shots = [...o.shots].sort((a, b) => a.idx - b.idx);
  shots.forEach((s, i) => {
    const base =
      s.clipSeconds && s.clipSeconds > 1 ? s.clipSeconds : (s.plannedSeconds ?? o.shotSeconds);
    const need = s.narrationSeconds ? s.narrationSeconds + NARRATION_LEAD + NARRATION_TAIL : 0;
    const want = t + Math.max(base, need);
    const end = snap(o.beats ?? null, want, t + Math.max(need, 1.5), t + Math.max(base, need));
    const seconds = round(end - t);
    segments.push({
      kind: "shot",
      idx: s.idx,
      chapter: s.chapter,
      start: round(t),
      seconds,
      chapterStart: i === 0 || shots[i - 1]!.chapter !== s.chapter,
      chapterEnd: i === shots.length - 1 || shots[i + 1]!.chapter !== s.chapter,
      narrationAt: s.narrationSeconds ? round(t + NARRATION_LEAD) : null,
    });
    t += seconds;
  });
  if (o.letter) {
    // Read aloud when there is audio; otherwise give people time to read it.
    const read = o.letter.audioSeconds ?? Math.min(40, Math.max(10, o.letter.text.length / 14));
    const seconds = round(read + 2.5);
    segments.push({
      kind: "letter",
      start: round(t),
      seconds,
      audioAt: o.letter.audioSeconds ? round(t + 1) : null,
    });
    t += seconds;
  }
  const creditsAt = round(t);
  const credits = o.songSeconds ? Math.min(30, Math.max(16, o.songSeconds)) : 14;
  segments.push({ kind: "credits", start: creditsAt, seconds: credits });
  t += credits;
  return { segments, total: round(t), creditsAt };
}

/** Pick `n` evenly spread items (for picture-book pages), keeping order. */
export function spread<T>(items: T[], n: number): T[][] {
  if (items.length <= n) return items.map((x) => [x]);
  const groups: T[][] = [];
  for (let g = 0; g < n; g++) {
    const from = Math.round((g * items.length) / n);
    const to = Math.round(((g + 1) * items.length) / n);
    groups.push(items.slice(from, to));
  }
  return groups;
}

/** Greedy word wrap for drawtext and PDFs. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + " " + word).length > width) {
        out.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/**
 * Video bitrate (kbit/s) that keeps a file under the storage upload limit, with headroom
 * for audio and the container, capped at a quality ceiling.
 */
export function videoKbps(seconds: number, limitBytes: number, ceilingKbps: number) {
  const budget = (limitBytes * 0.92 * 8) / 1000 / Math.max(1, seconds) - 192;
  return Math.max(800, Math.min(ceilingKbps, Math.floor(budget)));
}
