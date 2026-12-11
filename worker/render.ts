#!/usr/bin/env bun
// Render worker: claims finished orders from xmas-api, assembles the movie with ffmpeg,
// makes the printable add-ons and the bedtime-story MP3, uploads everything to the signed
// upload URLs it was given, then reports back. Runs on GitHub Actions (render.yml, proven
// by an OIDC token, no stored secret) or locally:
//
//   XMAS_WORKER_KEY=… bun worker/render.ts            # render everything that is ready
//   XMAS_WORKER_KEY=… bun worker/render.ts --once     # at most one order
//   bun worker/render.ts --manifest m.json --out dir  # offline: render a saved manifest
//
// Needs ffmpeg and ffprobe on PATH.

import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pictureBook, stockingCard } from "./documents";
import { type BeatGrid, beatGrid } from "./beats";
import { FADE, plan, type Plan, type Segment, spread, videoKbps, wrap } from "./plan";

const API =
  process.env["XMAS_API_URL"] ?? "https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/xmas-api";
const FONTS = join(import.meta.dir, "fonts");
const FONT = join(FONTS, "Fraunces_600SemiBold.ttf");
const FONT_REGULAR = join(FONTS, "Fraunces_400Regular.ttf");
const FONT_ITALIC = join(FONTS, "Fraunces_400Regular_Italic.ttf");
/** The storage upload limit (fillsign: 1 GB per file since 2026-12-11). */
const UPLOAD_LIMIT = Number(process.env["XMAS_UPLOAD_LIMIT"] ?? 1024 * 1024 * 1024);
const W = 1920;
const H = 1080;
const FPS = 30;
const PICTURE_BOOK_PAGES = 12;
const BUDGET_MS = Number(process.env["XMAS_RENDER_BUDGET_MIN"] ?? 40) * 60_000;

export type Manifest = {
  job?: { id: string; runId: string };
  order: { id: string; length: string; addons: string[] };
  title: string;
  tagline: string;
  poster: string | null;
  hero: string | null;
  chapters: { title: string }[];
  shots: {
    idx: number;
    chapter: number;
    duration: number;
    energy?: number;
    narration: string;
    clip: string | null;
    audio: string | null;
    still: string | null;
  }[];
  score: string | null;
  song: string | null;
  letter: { text: string; audio: string | null } | null;
  bedtime: { title: string; parts: (string | null)[] } | null;
  credits: { starring: string[]; from: string; title: string; brand: string };
  names: string[];
  shareUrl: string;
  uploads: Record<string, { path: string; url: string }>;
};

// ----------------------------------------------------------------------------- process

async function run(cmd: string[], what: string): Promise<string> {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code !== 0)
    throw new Error(`${what} failed (${code}): ${err.trim().split("\n").slice(-6).join(" | ")}`);
  return out;
}

const ffmpeg = (args: string[], what: string) =>
  run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args], what);

async function seconds(file: string): Promise<number> {
  const out = await run(
    ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
    `probe ${file}`,
  );
  const n = Number(out.trim());
  return Number.isFinite(n) ? n : 0;
}

async function download(url: string, file: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await writeFile(file, new Uint8Array(await res.arrayBuffer()));
      return file;
    } catch (e) {
      if (attempt >= 3) throw new Error(`download ${file}: ${(e as Error).message}`);
      await Bun.sleep(1500 * attempt);
    }
  }
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x);
    }),
  );
}

// ----------------------------------------------------------------------------- filters

/** Escape a literal path or value for use inside a filtergraph option. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");

let textN = 0;
async function textFile(dir: string, text: string) {
  const f = join(dir, `text-${textN++}.txt`);
  await writeFile(f, text);
  return f;
}

type Text = {
  text: string;
  font?: string;
  size: number;
  x: string;
  y: string;
  color?: string;
  /** Seconds: fade in from `in`, fade out ending at `out`. */
  in?: number;
  out?: number;
  spacing?: number;
};

async function drawtext(dir: string, t: Text) {
  const file = await textFile(dir, t.text);
  const parts = [
    `fontfile='${esc(t.font ?? FONT)}'`,
    `textfile='${esc(file)}'`,
    `expansion=none`,
    `fontsize=${t.size}`,
    `fontcolor=${t.color ?? "0xFDF8EE"}`,
    `x='${t.x}'`,
    `y='${t.y}'`,
    `line_spacing=${t.spacing ?? Math.round(t.size * 0.35)}`,
    `shadowcolor=black@0.55`,
    `shadowx=2`,
    `shadowy=2`,
  ];
  if (t.in !== undefined && t.out !== undefined) {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    const a = r(t.in);
    const b = r(t.out);
    parts.push(
      `alpha='if(lt(t,${a}),0,if(lt(t,${r(a + 0.6)}),(t-${a})/0.6,if(lt(t,${r(b - 0.6)}),1,if(lt(t,${b}),(${b}-t)/0.6,0))))'`,
    );
  }
  return `drawtext=${parts.join(":")}`;
}

const fades = (seconds: number, fadeIn: boolean, fadeOut: boolean) =>
  [
    fadeIn ? `fade=t=in:st=0:d=${FADE}` : "",
    fadeOut ? `fade=t=out:st=${Math.max(0, seconds - FADE)}:d=${FADE}` : "",
  ].filter(Boolean);

// Fill 16:9 from any shape. Clips come back 4:3 and stills 3:2, so the crop keeps more of
// the top than the bottom: heads matter, floors don't.
// Clips are now 16:9 (keyframes are drawn 16:9); older 4:3 clips and stills still fit.
const COVER =
  `scale=${W}:${H}:force_original_aspect_ratio=increase,` +
  `crop=${W}:${H}:(in_w-${W})/2:(in_h-${H})*0.3,setsar=1`;
const ENCODE = [
  "-c:v",
  "libx264",
  "-preset",
  "veryfast",
  "-crf",
  "16",
  "-pix_fmt",
  "yuv420p",
  "-r",
  `${FPS}`,
  "-an",
];

/** Slow push-in on a still image, `seconds` long. */
function kenBurns(seconds: number) {
  const frames = Math.round(seconds * FPS);
  return [
    `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase`,
    `crop=${W * 2}:${H * 2}`,
    `zoompan=z='min(zoom+0.0007,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS}`,
    `setsar=1`,
  ].join(",");
}

const ORDINALS = ["One", "Two", "Three", "Four", "Five", "Six"];

// ----------------------------------------------------------------------------- render

type Local = {
  poster: string | null;
  posterJpg: string | null;
  hero: string | null;
  shots: Map<
    number,
    { clip: string | null; audio: string | null; still: string | null; stillJpg: string | null }
  >;
  score: string | null;
  song: string | null;
  letterAudio: string | null;
  bedtime: string[];
};

async function fetchInputs(m: Manifest, dir: string): Promise<Local> {
  const jobs: { url: string; file: string }[] = [];
  const want = (url: string | null | undefined, name: string) => {
    if (!url) return null;
    const file = join(dir, name);
    jobs.push({ url, file });
    return file;
  };
  const local: Local = {
    poster: want(m.poster, "poster.img"),
    posterJpg: null,
    hero: want(m.hero, "hero.img"),
    shots: new Map(),
    score: want(m.score, "score.mp3"),
    song: want(m.song, "song.mp3"),
    letterAudio: want(m.letter?.audio, "letter.mp3"),
    bedtime: [],
  };
  for (const s of m.shots)
    local.shots.set(s.idx, {
      clip: want(s.clip, `clip-${s.idx}.mp4`),
      audio: want(s.audio, `narr-${s.idx}.mp3`),
      still: want(s.still, `still-${s.idx}.img`),
      stillJpg: null,
    });
  (m.bedtime?.parts ?? []).forEach((p, i) => {
    const f = want(p, `bedtime-${i}.mp3`);
    if (f) local.bedtime.push(f);
  });
  await pool(jobs, 8, async (j) => void (await download(j.url, j.file)));
  if (local.poster) {
    local.posterJpg = join(dir, "poster.jpg");
    await ffmpeg(["-i", local.poster, "-q:v", "3", local.posterJpg], "poster jpg");
  }
  return local;
}

async function planFor(m: Manifest, local: Local): Promise<Plan> {
  const shots = await Promise.all(
    m.shots.map(async (s) => {
      const l = local.shots.get(s.idx)!;
      return {
        idx: s.idx,
        chapter: s.chapter,
        clipSeconds: l.clip ? await seconds(l.clip) : null,
        narrationSeconds: l.audio ? await seconds(l.audio) : null,
        plannedSeconds: s.duration,
      };
    }),
  );
  const beats = local.score ? await scoreBeats(local.score).catch(() => null) : null;
  console.log(
    beats
      ? `  beats: ${beats.bpm.toFixed(1)} BPM from ${beats.offset.toFixed(2)}s (confidence ${beats.confidence.toFixed(2)})`
      : "  beats: none found, cuts stay where the shots end",
  );
  return plan({
    beats,
    shots,
    shotSeconds: m.shots[0]?.duration ?? 6,
    letter: m.letter
      ? {
          text: m.letter.text,
          audioSeconds: local.letterAudio ? await seconds(local.letterAudio) : null,
        }
      : null,
    songSeconds: local.song ? await seconds(local.song) : null,
  });
}

/** Decode the score to mono and find its beat grid. */
async function scoreBeats(file: string): Promise<BeatGrid | null> {
  const p = Bun.spawn(
    ["ffmpeg", "-v", "error", "-i", file, "-ac", "1", "-ar", "22050", "-f", "f32le", "-"],
    { stdout: "pipe", stderr: "ignore" },
  );
  const buf = await new Response(p.stdout).arrayBuffer();
  if ((await p.exited) !== 0) return null;
  return beatGrid(new Float32Array(buf), 22050);
}

async function titleSegment(m: Manifest, local: Local, seg: Segment, dir: string, out: string) {
  const d = seg.seconds;
  const texts = [
    await drawtext(dir, {
      text: m.title,
      size: m.title.length > 26 ? 76 : 96,
      x: "(w-text_w)/2",
      y: "h*0.68",
      in: 0.8,
      out: d - 0.3,
    }),
  ];
  if (m.tagline)
    texts.push(
      await drawtext(dir, {
        text: m.tagline,
        font: FONT_ITALIC,
        size: 40,
        x: "(w-text_w)/2",
        y: "h*0.68+130",
        in: 1.4,
        out: d - 0.3,
      }),
    );
  const from = m.credits.from.trim();
  if (from)
    texts.unshift(
      await drawtext(dir, {
        text: `${from} ${/ & | and /.test(from) ? "present" : "presents"}`,
        font: FONT_ITALIC,
        size: 36,
        x: "(w-text_w)/2",
        y: "h*0.68-70",
        in: 0.3,
        out: d - 0.3,
        color: "0xF4C873",
      }),
    );
  const shade = `drawbox=x=0:y=ih*0.55:w=iw:h=ih*0.45:color=black@0.42:t=fill`;
  const tail = [shade, ...texts, ...fades(d, true, true), "format=yuv420p"].join(",");
  if (local.hero) {
    await ffmpeg(
      [
        "-i",
        local.hero,
        "-filter_complex",
        `[0:v]${kenBurns(d)},${tail}[v]`,
        "-map",
        "[v]",
        "-t",
        `${d}`,
        ...ENCODE,
        out,
      ],
      "title (hero)",
    );
  } else if (local.poster) {
    const graph =
      `[0:v]split[a][b];[a]${COVER},boxblur=30:2,eq=brightness=-0.18[bg];` +
      // The poster carries its own title: show it as it is.
      `[b]scale=-2:${H - 80}[fg];[bg][fg]overlay=(W-w)/2:40,` +
      `${[...fades(d, true, true), "format=yuv420p"].join(",")}[v]`;
    await ffmpeg(
      [
        "-loop",
        "1",
        "-t",
        `${d}`,
        "-i",
        local.poster,
        "-filter_complex",
        graph,
        "-map",
        "[v]",
        "-t",
        `${d}`,
        ...ENCODE,
        out,
      ],
      "title (poster)",
    );
  } else {
    await ffmpeg(
      [
        "-f",
        "lavfi",
        "-i",
        `color=c=0x101522:s=${W}x${H}:d=${d}:r=${FPS}`,
        "-vf",
        tail,
        "-t",
        `${d}`,
        ...ENCODE,
        out,
      ],
      "title (plain)",
    );
  }
}

async function shotSegment(
  m: Manifest,
  local: Local,
  seg: Extract<Segment, { kind: "shot" }>,
  dir: string,
  out: string,
) {
  const l = local.shots.get(seg.idx)!;
  const d = seg.seconds;
  const extra: string[] = [];
  if (seg.chapterStart) {
    const title = m.chapters[seg.chapter - 1]?.title ?? "";
    extra.push(
      await drawtext(dir, {
        text: `Chapter ${ORDINALS[seg.chapter - 1] ?? seg.chapter}`,
        font: FONT_ITALIC,
        size: 34,
        x: "90",
        y: "h-210",
        in: 0.5,
        out: Math.min(d, 4.2),
      }),
      await drawtext(dir, {
        text: title,
        size: 58,
        x: "90",
        y: "h-160",
        in: 0.7,
        out: Math.min(d, 4.2),
      }),
    );
  }
  const tail = [...extra, ...fades(d, seg.chapterStart, seg.chapterEnd), "format=yuv420p"].join(
    ",",
  );
  if (l.clip) {
    const clipSeconds = await seconds(l.clip);
    const pad = Math.max(0, d - clipSeconds + 0.2);
    const vf = `${COVER},fps=${FPS},tpad=stop_mode=clone:stop_duration=${pad.toFixed(3)},trim=duration=${d},setpts=PTS-STARTPTS,${tail}`;
    await ffmpeg(["-i", l.clip, "-vf", vf, "-t", `${d}`, ...ENCODE, out], `shot ${seg.idx}`);
  } else if (l.still) {
    await ffmpeg(
      [
        "-i",
        l.still,
        "-filter_complex",
        `[0:v]${kenBurns(d)},${tail}[v]`,
        "-map",
        "[v]",
        "-t",
        `${d}`,
        ...ENCODE,
        out,
      ],
      `shot ${seg.idx} (still)`,
    );
  } else {
    throw new Error(`shot ${seg.idx} has neither a clip nor a still`);
  }
}

async function backdrop(local: Local, d: number) {
  // A dark, blurred poster behind text cards; plain night blue without one.
  return local.poster
    ? {
        input: ["-loop", "1", "-t", `${d}`, "-i", local.poster],
        filter: `${COVER},boxblur=40:3,eq=brightness=-0.32:saturation=0.8`,
      }
    : {
        input: ["-f", "lavfi", "-i", `color=c=0x101522:s=${W}x${H}:d=${d}:r=${FPS}`],
        filter: "null",
      };
}

async function letterSegment(m: Manifest, local: Local, seg: Segment, dir: string, out: string) {
  const d = seg.seconds;
  const body = m.letter!.text.trim();
  const width = body.length > 700 ? 64 : body.length > 350 ? 56 : 48;
  const lines = wrap(body, width);
  const size = lines.length > 14 ? 30 : lines.length > 10 ? 36 : 42;
  const bg = await backdrop(local, d);
  const texts = [
    await drawtext(dir, {
      text: "A letter for you",
      font: FONT_ITALIC,
      size: 44,
      x: "(w-text_w)/2",
      y: "110",
      in: 0.4,
      out: d - 0.2,
      color: "0xF4C873",
    }),
    await drawtext(dir, {
      text: lines.join("\n"),
      font: FONT_REGULAR,
      size,
      x: "(w-text_w)/2",
      y: `max(210,(h-text_h)/2+40)`,
      in: 0.8,
      out: d - 0.2,
      spacing: Math.round(size * 0.55),
    }),
  ];
  const vf = [bg.filter, ...texts, ...fades(d, true, true), "format=yuv420p"].join(",");
  await ffmpeg([...bg.input, "-vf", vf, "-t", `${d}`, ...ENCODE, out], "letter");
}

async function creditsSegment(m: Manifest, seg: Segment, dir: string, out: string) {
  const d = seg.seconds;
  const c = m.credits;
  const starring = c.starring.length ? c.starring : m.names;
  const block = (text: string, size: number, y: string, font = FONT, color?: string, at = 0.6) =>
    drawtext(dir, {
      text,
      size,
      x: "(w-text_w)/2",
      y,
      font,
      in: at,
      out: d - 0.3,
      ...(color ? { color } : {}),
    });
  const texts = [
    await block(m.title, 68, "h*0.16"),
    await block("Starring", 34, "h*0.16+130", FONT_ITALIC, "0xF4C873", 1.2),
    await block(starring.join("\n"), 52, "h*0.16+190", FONT, undefined, 1.6),
  ];
  const afterNames = `h*0.16+190+${starring.length * 74 + 50}`;
  if (c.from) {
    texts.push(
      await block("With love from", 34, afterNames, FONT_ITALIC, "0xF4C873", 2.4),
      await block(c.from, 52, `${afterNames}+60`, FONT, undefined, 2.8),
    );
  }
  texts.push(await block(`Made with ${c.brand}`, 26, "h-110", FONT_ITALIC, "0xC9C2B8", 3.5));
  const vf = [...texts, ...fades(d, true, true), "format=yuv420p"].join(",");
  await ffmpeg(
    [
      "-f",
      "lavfi",
      "-i",
      `color=c=0x0E1320:s=${W}x${H}:d=${d}:r=${FPS}`,
      "-vf",
      vf,
      "-t",
      `${d}`,
      ...ENCODE,
      out,
    ],
    "credits",
  );
}

/** Narration at its offsets, score ducked under it, song under the credits. */
function audioGraph(p: Plan, local: Local) {
  const inputs: string[] = [];
  const filters: string[] = [];
  const add = (file: string) => {
    inputs.push("-i", file);
    return inputs.length / 2; // video is input 0
  };
  const norm = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
  const voices: string[] = [];
  for (const seg of p.segments) {
    const file =
      seg.kind === "shot" && seg.narrationAt !== null
        ? local.shots.get(seg.idx)?.audio
        : seg.kind === "letter" && seg.audioAt !== null
          ? local.letterAudio
          : null;
    const at = seg.kind === "shot" ? seg.narrationAt : seg.kind === "letter" ? seg.audioAt : null;
    if (!file || at === null) continue;
    const i = add(file);
    const ms = Math.round(at * 1000);
    filters.push(`[${i}:a]${norm},adelay=${ms}:all=1[v${voices.length}]`);
    voices.push(`[v${voices.length}]`);
  }
  filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${p.total}[base]`);
  const mix = ["[base]"];
  let key: string | null = null;
  if (voices.length) {
    filters.push(
      `${voices.join("")}amix=inputs=${voices.length}:normalize=0:duration=longest,asplit=2[voice][key]`,
    );
    mix.push("[voice]");
    key = "[key]";
  }
  if (local.score) {
    const i = add(local.score);
    const end = local.song ? p.creditsAt + 1.5 : p.total;
    filters.push(
      `[${i}:a]${norm},apad,atrim=0:${end},volume=0.42,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, end - 3)}:d=3[score]`,
    );
    if (key) {
      filters.push(
        `[score]${key}sidechaincompress=threshold=0.02:ratio=8:attack=20:release=500[duck]`,
      );
      mix.push("[duck]");
    } else mix.push("[score]");
  } else if (key) {
    filters.push(`${key}anullsink`);
  }
  if (local.song) {
    const i = add(local.song);
    const d = p.total - p.creditsAt;
    filters.push(
      `[${i}:a]${norm},atrim=0:${d},afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, d - 3)}:d=3,volume=0.6,adelay=${Math.round(p.creditsAt * 1000)}:all=1[song]`,
    );
    mix.push("[song]");
  }
  filters.push(
    `${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`,
  );
  return { inputs, graph: filters.join(";") };
}

export async function renderMovie(m: Manifest, dir: string) {
  const t0 = Date.now();
  const local = await fetchInputs(m, dir);
  const p = await planFor(m, local);
  console.log(`  plan: ${p.segments.length} segments, ${p.total.toFixed(1)}s`);

  const segFiles: string[] = [];
  await pool(
    p.segments.map((s, i) => ({ s, i })),
    Number(process.env["XMAS_RENDER_JOBS"] ?? 3),
    async ({ s, i }) => {
      const out = join(dir, `seg-${String(i).padStart(3, "0")}.mp4`);
      if (s.kind === "title") await titleSegment(m, local, s, dir, out);
      else if (s.kind === "shot") await shotSegment(m, local, s, dir, out);
      else if (s.kind === "letter") await letterSegment(m, local, s, dir, out);
      else await creditsSegment(m, s, dir, out);
      segFiles[i] = out;
    },
  );
  const list = join(dir, "segments.txt");
  await writeFile(list, segFiles.map((f) => `file '${f}'`).join("\n"));
  const video = join(dir, "video.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", video], "concat");

  const a = audioGraph(p, local);
  const out1080 = join(dir, "movie-1080.mp4");
  const kbps = videoKbps(p.total, UPLOAD_LIMIT, 8000);
  await ffmpeg(
    [
      "-i",
      video,
      ...a.inputs,
      "-filter_complex",
      a.graph,
      "-map",
      "0:v",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "19",
      "-maxrate",
      `${kbps}k`,
      "-bufsize",
      `${kbps * 2}k`,
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-t",
      `${p.total}`,
      "-movflags",
      "+faststart",
      "-metadata",
      `title=${m.title}`,
      out1080,
    ],
    "encode 1080p",
  );
  const out720 = join(dir, "movie-720.mp4");
  await ffmpeg(
    [
      "-i",
      out1080,
      "-vf",
      "scale=1280:720",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "22",
      "-maxrate",
      "3000k",
      "-bufsize",
      "6000k",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      out720,
    ],
    "encode 720p",
  );
  console.log(`  movie: ${p.total.toFixed(1)}s in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  return {
    local,
    plan: p,
    files: { mp4_1080: out1080, mp4_720: out720 } as Record<string, string>,
  };
}

async function renderExtras(m: Manifest, local: Local, dir: string, files: Record<string, string>) {
  const poster = local.posterJpg ? new Uint8Array(await readFile(local.posterJpg)) : null;
  const card = join(dir, "stocking-card.pdf");
  await writeFile(
    card,
    await stockingCard({
      title: m.title,
      poster,
      shareUrl: m.shareUrl,
      starring: m.credits.starring,
      from: m.credits.from,
      brand: m.credits.brand,
    }),
  );
  files["stocking_card_pdf"] = card;

  if (m.uploads["picture_book_pdf"] || !m.job) {
    const groups = spread(
      m.shots.filter((s) => local.shots.get(s.idx)?.still),
      PICTURE_BOOK_PAGES,
    );
    const pages = [];
    for (const g of groups) {
      const first = local.shots.get(g[0]!.idx)!;
      const jpg = join(dir, `page-${g[0]!.idx}.jpg`);
      await ffmpeg(["-i", first.still!, "-vf", "scale=1600:-2", "-q:v", "3", jpg], "page image");
      pages.push({
        image: new Uint8Array(await readFile(jpg)),
        text: g.map((s) => s.narration).join(" "),
      });
    }
    const book = join(dir, "picture-book.pdf");
    await writeFile(
      book,
      await pictureBook({
        title: m.title,
        tagline: m.tagline,
        poster,
        pages,
        starring: m.credits.starring,
        from: m.credits.from,
        brand: m.credits.brand,
      }),
    );
    files["picture_book_pdf"] = book;
  }

  if (local.bedtime.length) {
    const mp3 = join(dir, "bedtime-story.mp3");
    const ins = local.bedtime.flatMap((f) => ["-i", f]);
    const graph = `${local.bedtime.map((_, i) => `[${i}:a]`).join("")}concat=n=${local.bedtime.length}:v=0:a=1[a]`;
    await ffmpeg(
      [
        ...ins,
        "-filter_complex",
        graph,
        "-map",
        "[a]",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-metadata",
        `title=${m.bedtime?.title ?? "Bedtime story"}`,
        mp3,
      ],
      "bedtime mp3",
    );
    files["bedtime_mp3"] = mp3;
  }
}

// ----------------------------------------------------------------------------- api

async function authHeaders(): Promise<Record<string, string>> {
  const key = process.env["XMAS_WORKER_KEY"];
  if (key) return { "x-worker-key": key };
  const url = process.env["ACTIONS_ID_TOKEN_REQUEST_URL"];
  const token = process.env["ACTIONS_ID_TOKEN_REQUEST_TOKEN"];
  if (url && token) {
    // Fresh each call: these tokens live for minutes and a render can take longer.
    const res = await fetch(`${url}&audience=xmas-render`, {
      headers: { authorization: `bearer ${token}` },
    });
    if (!res.ok) throw new Error(`OIDC token ${res.status}`);
    return { authorization: `Bearer ${((await res.json()) as { value: string }).value}` };
  }
  throw new Error("Set XMAS_WORKER_KEY, or run in the render workflow (id-token: write).");
}

async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}

const TYPES: Record<string, string> = {
  mp4_1080: "video/mp4",
  mp4_720: "video/mp4",
  stocking_card_pdf: "application/pdf",
  picture_book_pdf: "application/pdf",
  bedtime_mp3: "audio/mpeg",
};

async function upload(url: string, file: string, type: string) {
  const size = (await stat(file)).size;
  if (size > UPLOAD_LIMIT) throw new Error(`${file} is ${size} bytes, over the upload limit`);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: "PUT",
      headers: { "content-type": type, "x-upsert": "true" },
      body: Bun.file(file),
    });
    if (res.ok) return size;
    const msg = `upload ${file}: ${res.status} ${(await res.text()).slice(0, 200)}`;
    if (attempt >= 3 || res.status < 500) throw new Error(msg);
    await Bun.sleep(2000 * attempt);
  }
}

async function renderJob(m: Manifest) {
  const dir = await mkdtemp(join(tmpdir(), "xmas-render-"));
  try {
    const { local, files } = await renderMovie(m, dir);
    await renderExtras(m, local, dir, files);
    const outputs: string[] = [];
    for (const [kind, file] of Object.entries(files)) {
      const target = m.uploads[kind];
      if (!target) continue;
      const size = await upload(target.url, file, TYPES[kind] ?? "application/octet-stream");
      console.log(`  uploaded ${kind} (${(size / 1e6).toFixed(1)} MB)`);
      outputs.push(kind);
    }
    await api("/worker/done", { jobId: m.job!.id, runId: m.job!.runId, outputs });
    console.log(`order ${m.order.id}: delivered`);
  } catch (e) {
    console.error(`order ${m.order.id}: ${(e as Error).message}`);
    await api("/worker/fail", {
      jobId: m.job!.id,
      runId: m.job!.runId,
      error: (e as Error).message,
    }).catch((x: unknown) => console.error(`  could not report failure: ${(x as Error).message}`));
    process.exitCode = 1;
  } finally {
    if (!process.env["XMAS_KEEP_FILES"]) await rm(dir, { recursive: true, force: true });
    else console.log(`  files kept in ${dir}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 ? (args[i + 1] ?? "") : null;
  };
  const manifestFile = flag("--manifest");
  if (manifestFile !== null) {
    // Offline: render a saved manifest (signed URLs must still be valid) into --out.
    const m = JSON.parse(await readFile(manifestFile, "utf8")) as Manifest;
    const out = flag("--out") || (await mkdtemp(join(tmpdir(), "xmas-out-")));
    await mkdir(out, { recursive: true });
    const { local, files } = await renderMovie(m, out);
    await renderExtras(m, local, out, files);
    console.log(files);
    return;
  }
  const once = args.includes("--once");
  const started = Date.now();
  let done = 0;
  while (Date.now() - started < BUDGET_MS) {
    const claim = await api<Manifest & { job: { id: string; runId: string } | null }>(
      "/worker/claim",
      {},
    );
    if (!claim.job) break;
    console.log(
      `order ${claim.order.id}: rendering (${claim.order.length}, ${claim.shots.length} shots)`,
    );
    if (args.includes("--save-manifest"))
      await writeFile(
        join(tmpdir(), `manifest-${claim.order.id}.json`),
        JSON.stringify(claim, null, 2),
      );
    await renderJob(claim);
    done++;
    if (once) break;
  }
  console.log(done ? `rendered ${done} order(s)` : "nothing to render");
}

if (import.meta.main) await main();
