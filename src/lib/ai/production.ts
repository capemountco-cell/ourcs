// Prompts and schemas for the post-purchase pipeline (script, keyframes, motion, music,
// song, bedtime story) and the pre-purchase hero still. Pure, so it is unit-tested and
// shared by the edge function and the acceptance script.

import { branchOf, grandkidsCount, peopleOf } from "../funnel/answers";
import type { Answers } from "../funnel/types";
import { LENGTHS, type Length } from "../pricing";
import {
  castOf,
  characterBrief,
  displayName,
  joinNames,
  posterTitle,
  starsOf,
  storyBrief,
  type CastMember,
} from "./brief";

/** Shot lengths the animation model can make (it takes 2 to 12 s; we use 2 to 10). */
export const MIN_SHOT = 2;
export const MAX_SHOT = 10;
/** Legacy fixed length, still used for old scripts without per-shot durations. */
export const SHOT_SECONDS = 6;
/** The title card before the first shot (worker/plan.ts TITLE_SECONDS). */
export const TITLE_SECONDS = 6;

export const SCENE_STYLE =
  "Premium feature-film 3D animation, the same style as the character references: appealing, " +
  "expressive characters with believable skin, hair and fabric detail; volumetric, motivated " +
  "light with soft global illumination and a warm rim light; rich Christmas palette (deep " +
  "evergreen, navy night skies, warm cream and amber lights, touches of gold and red); " +
  "cinematic composition with clear foreground, midground and background depth and a shallow " +
  "depth of field. Wide 16:9 movie frame. No text, letters, captions, signs, logos or " +
  "watermarks anywhere.";

export type StoryChapter = { title: string; quote: string; beat: string };

export type ScriptShot = {
  chapter: number;
  characters: string[];
  setting: string;
  /** Shot size, lens and one camera move. */
  camera: string;
  lighting?: string;
  action: string;
  /** Faces and body language: the acting. */
  performance?: string;
  /** Seconds on screen, MIN_SHOT..MAX_SHOT. */
  duration?: number;
  /** May be empty: the music carries the shot. */
  narration: string;
  /** 1 calm .. 5 peak; shapes the score. */
  energy?: number;
};
export type Script = { chapters: { title: string }[]; shots: ScriptShot[] };

/** Seconds of story (shots only) per movie length: 90, 120 or 180. */
export function storySecondsFor(length: Length): number {
  return (LENGTHS.find((l) => l.id === length)?.shots ?? 15) * SHOT_SECONDS;
}

/** Strict JSON schema for the script; durations and the total are enforced after the call. */
export function scriptSchema(cast: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["chapters", "shots"],
    properties: {
      chapters: {
        type: "array",
        description: "Exactly 5 chapters, in order.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title"],
          properties: { title: { type: "string", description: "Short chapter title." } },
        },
      },
      shots: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "chapter",
            "duration",
            "characters",
            "setting",
            "camera",
            "lighting",
            "action",
            "performance",
            "narration",
            "energy",
          ],
          properties: {
            chapter: { type: "integer", description: "1 to 5" },
            duration: {
              type: "integer",
              description: `Seconds on screen, ${MIN_SHOT} to ${MAX_SHOT}.`,
            },
            characters: {
              type: "array",
              description: "Cast keys visible in the shot (may be empty for an establishing shot).",
              items: { type: "string", enum: cast },
            },
            setting: {
              type: "string",
              description: "Where, time of day, weather, and the specific props; one sentence.",
            },
            camera: {
              type: "string",
              description:
                "Shot size and lens, then ONE purposeful camera move, e.g. 'Close-up, 85mm, slow push in' or 'Extreme wide, crane up and over the rooftops'.",
            },
            lighting: {
              type: "string",
              description:
                "Motivated light and mood, e.g. 'warm firelight from the left, cool blue moonlight through the window, glowing string lights bokeh'.",
            },
            action: {
              type: "string",
              description:
                "What visibly happens in the shot: one clear, continuous, animatable action.",
            },
            performance: {
              type: "string",
              description:
                "The acting: each visible character's expression and body language, specific and readable.",
            },
            narration: {
              type: "string",
              description:
                "Narrator line, or an empty string when the music carries the shot. At most 2.4 words per second of the shot.",
            },
            energy: {
              type: "integer",
              description: "Musical energy of the moment, 1 (hushed) to 5 (peak).",
            },
          },
        },
      },
    },
  } as const;
}

function castLines(answers: Answers, cast: CastMember[]) {
  return cast.map(
    (c) =>
      `- ${c.person} = ${displayName(answers, c.person)}: ${characterBrief(answers, c.person)}`,
  );
}

const SCRIPT_RULES = (seconds: number) =>
  [
    `The shots add up to ${seconds} seconds (within 4 seconds), spread over 5 chapters in story ` +
      `order. Each shot is ${MIN_SHOT} to ${MAX_SHOT} seconds; most are 3 to 6.`,
    "Cut it like a great animated-movie trailer, not a slideshow:",
    "- Chapter 1 opens on a hook: a striking first image (a sweeping establishing shot or an " +
      "intimate close-up) that makes you lean in.",
    "- Vary the rhythm: quick 2 to 3 second montage runs where life rushes by, against one or " +
      "two long, held emotional beats of 7 to 10 seconds.",
    "- Vary the shot sizes: never the same size twice in a row. Mix establishing wides, " +
      "mediums, close-ups on faces and inserts of meaningful objects.",
    "- Build: rising energy through chapters 2 to 4, a turn, the climax in chapter 5, then one " +
      "warm, held final moment at Christmas with the feeling asked for.",
    "- Every shot has one purposeful camera move (push in, pull back, crane up, track along, " +
      "orbit, follow) and motivated, specific lighting (firelight, string lights, golden hour, " +
      "moonlight on snow, cold blue dusk with warm windows).",
    "- Acting carries it: give each visible character a specific, readable expression and " +
      "gesture. Faces show the emotion.",
    "Each shot is one continuous moment an animator can make from a single still: one setting, " +
      "one clear action. No cuts inside a shot, no text on screen.",
    "Narration is a warm storyteller voice, past tense, and uses the names. Put it on about half " +
      "the shots: always the first and the last, and the emotional beats. Leave it empty on " +
      "montage shots and payoffs where the music should carry the moment. At most 2.4 words per " +
      "second of the shot.",
    "This is the whole value of the gift: every chapter must show specific details from the " +
      "customer's answers on screen (their places, rituals, inside jokes, nicknames, pets, " +
      "objects), not generic Christmas scenes.",
    "Energy 1 to 5 per shot shapes the score: hushed opening, building, peak at the climax, " +
      "warm resolve.",
    "Only use the cast keys given. Keep it family-friendly and true to the customer's answers; " +
      "never invent sensitive facts about real people.",
  ].join("\n");

export function scriptPrompt(o: {
  answers: Answers;
  length: Length;
  story: { synopsis: string; chapters: StoryChapter[] } | null;
  letter: boolean;
}) {
  const cast = castOf(o.answers);
  const seconds = storySecondsFor(o.length);
  const instructions =
    "You are the screenwriter and director of a short personalised animated Christmas movie. " +
    SCRIPT_RULES(seconds);
  const input = [
    `Title: "${posterTitle(o.answers)}". ${who(o.answers)}`,
    "",
    "Cast (key = name: description):",
    ...castLines(o.answers, cast),
    "",
    o.story
      ? [
          "Approved outline:",
          o.story.synopsis,
          ...o.story.chapters.map((c, i) => `Chapter ${i + 1}: ${c.title}. ${c.beat}`),
        ].join("\n")
      : "",
    "",
    "The customer's answers:",
    ...storyBrief(o.answers).map((l) => `- ${l}`),
    o.letter ? "\nA personal letter is read after the last chapter, so end gently." : "",
  ].join("\n");
  return { instructions, input, schema: scriptSchema(cast.map((c) => c.person)), seconds };
}

/**
 * The director's pass: a second read of the draft that sharpens it into a trailer-quality
 * shot list (rhythm, shot variety, camera, light, acting, fewer and better lines).
 */
export function directorPrompt(o: { answers: Answers; length: Length; draft: Script }) {
  const cast = castOf(o.answers);
  const seconds = storySecondsFor(o.length);
  const instructions =
    "You are the director of a feature animation studio, giving a screenwriter's draft its " +
    "final pass before it goes to the animators. Keep the story, the chapters and every " +
    "personal detail from the answers, but make it play like a trailer people watch twice. " +
    "Check every rule below and fix what breaks it: re-cut the rhythm (split slow shots into " +
    "quick montage runs, hold the one or two big emotional moments longer), vary shot sizes, " +
    "make every camera move purposeful and every light motivated, make the acting specific " +
    "(a raised eyebrow, a squeeze of the hand, a laugh that bends them over), cut weak or " +
    "explaining narration and let the music carry those shots, and make the first and last " +
    "images unforgettable. Return the complete improved script.\n" +
    SCRIPT_RULES(seconds);
  const input = [
    `Title: "${posterTitle(o.answers)}". ${who(o.answers)}`,
    "Cast (key = name: description):",
    ...castLines(o.answers, cast),
    "",
    "The customer's answers:",
    ...storyBrief(o.answers).map((l) => `- ${l}`),
    "",
    "Draft script (JSON):",
    JSON.stringify(o.draft),
  ].join("\n");
  return { instructions, input, schema: scriptSchema(cast.map((c) => c.person)), seconds };
}

/** Revision: rewrite only the chapters with a change request, keep the rest word for word. */
export function revisionPrompt(o: {
  answers: Answers;
  length: Length;
  previous: Script;
  requests: Record<number, string>;
}) {
  const cast = castOf(o.answers);
  const seconds = storySecondsFor(o.length);
  const asks = Object.entries(o.requests)
    .filter(([, t]) => t.trim())
    .map(([ch, t]) => `- Chapter ${ch}: ${t.trim()}`);
  const instructions =
    "You revise the script of a short personalised animated Christmas movie. Apply the " +
    "customer's change requests to their chapters. Copy every other chapter's title and shots " +
    "exactly as they are. " +
    SCRIPT_RULES(seconds);
  const input = [
    `Title: "${posterTitle(o.answers)}".`,
    "Cast (key = name: description):",
    ...castLines(o.answers, cast),
    "",
    "Change requests:",
    ...asks,
    "",
    "Current script (JSON):",
    JSON.stringify(o.previous),
  ].join("\n");
  return { instructions, input, schema: scriptSchema(cast.map((c) => c.person)), seconds };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/**
 * Make the model's script fit: chapters 1..5, known cast only, whole-second durations in
 * range and long enough for their line, and a total within a few seconds of `seconds`.
 */
export function normalizeScript(s: Script, seconds: number, cast: string[]): Script {
  const known = new Set(cast);
  let shots: (ScriptShot & { duration: number })[] = s.shots
    .filter((x) => x.action?.trim())
    .map((x) => {
      const narration = (x.narration ?? "").trim();
      // A line needs about 1 s per 2.4 words plus a beat either side.
      const need = narration ? Math.ceil(words(narration) / 2.4 + 1) : MIN_SHOT;
      return {
        ...x,
        chapter: clamp(Math.round(x.chapter), 1, 5),
        characters: [...new Set(x.characters.filter((c) => known.has(c)))],
        narration,
        lighting: (x.lighting ?? "").trim(),
        performance: (x.performance ?? "").trim(),
        energy: clamp(Math.round(x.energy ?? 3), 1, 5),
        duration: clamp(Math.max(Math.round(x.duration ?? SHOT_SECONDS), need), MIN_SHOT, MAX_SHOT),
      };
    })
    .sort((a, b) => a.chapter - b.chapter);
  if (shots.length < 5) throw new Error(`script has only ${shots.length} shots`);
  const total = () => shots.reduce((t, x) => t + x.duration, 0);
  const minFor = (x: ScriptShot) =>
    x.narration ? clamp(Math.ceil(words(x.narration) / 2.4 + 1), MIN_SHOT, MAX_SHOT) : MIN_SHOT;
  // Too long: shorten the longest shots that have room, then drop from the fullest chapter.
  while (total() > seconds + 4) {
    const room = shots
      .map((x, i) => ({ i, slack: x.duration - Math.max(minFor(x), 3) }))
      .filter((r) => r.slack > 0)
      .sort((a, b) => shots[b.i]!.duration - shots[a.i]!.duration)[0];
    if (room) {
      shots[room.i]!.duration--;
      continue;
    }
    const counts = [1, 2, 3, 4, 5].map((c) => shots.filter((x) => x.chapter === c).length);
    const ch = counts.indexOf(Math.max(...counts)) + 1;
    const idx = shots.map((x) => x.chapter).lastIndexOf(ch);
    shots = shots.filter((_, i) => i !== idx);
  }
  // Too short: lengthen the calmest shots, a second at a time, up to 8 s.
  while (total() < seconds - 4) {
    const pick = shots
      .map((x, i) => ({ i, x }))
      .filter(({ x }) => x.duration < 8)
      .sort((a, b) => a.x.energy! - b.x.energy! || a.x.duration - b.x.duration)[0];
    if (!pick) break;
    shots[pick.i]!.duration++;
  }
  if (total() < seconds * 0.75) throw new Error(`script runs ${total()} of ${seconds} seconds`);
  const chapters = [1, 2, 3, 4, 5].map((i) => ({
    title: s.chapters[i - 1]?.title?.trim() || `Chapter ${i}`,
  }));
  return { chapters, shots };
}

function who(answers: Answers) {
  const b = branchOf(answers);
  return b === "partner"
    ? "A gift from one partner to the other."
    : b === "grandchild"
      ? grandkidsCount(answers) > 1
        ? `A gift from grandparents to their ${grandkidsCount(answers)} grandchildren, who all star.`
        : "A gift from grandparents to their grandchild."
      : "A gift from a parent to their child.";
}

export type RefMember = { key: string; name: string; role: string };

/** One still per shot, drawn with the characters' reference sheets. */
export function keyframePrompt(shot: ScriptShot, refs: RefMember[]) {
  const list = refs.length
    ? `Characters in the frame, each exactly once: ${refs
        .map((r, i) => `reference image ${i + 1} is ${r.name} (${r.role})`)
        .join("; ")}. Keep each character exactly as in their reference (face, hair, outfit, ` +
      `species, markings). No other people or animals.`
    : "No characters in this establishing shot.";
  return [
    "A single frame from a feature-length animated Christmas movie, as if paused mid-scene.",
    `Shot: ${shot.camera}.`,
    `Setting: ${shot.setting}`,
    shot.lighting ? `Lighting: ${shot.lighting}.` : "",
    `Moment: ${shot.action}`,
    shot.performance ? `Acting: ${shot.performance}` : "",
    list,
    SCENE_STYLE,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Motion prompt for the image-to-video model: the camera move, then the acting. */
export function motionPrompt(shot: ScriptShot) {
  return [
    `Camera: ${shot.camera}, smooth and deliberate like a film camera.`,
    shot.action,
    shot.performance ? `Acting: ${shot.performance}` : "",
    "Characters move with expressive, weighty, believable animation and keep their exact look.",
    "Premium 3D animated feature film; living background (drifting snow outdoors, flickering " +
      "fire, twinkling lights, breath in cold air).",
    "No text, no new characters, no cuts.",
  ]
    .filter(Boolean)
    .join(" ");
}

export const NEGATIVE_MOTION =
  "text, captions, watermark, extra people, extra limbs, distorted faces, flicker, cuts";

/** Hero still for the preview page: the cast together in a wide scene. */
export function heroPrompt(scene: string, refs: RefMember[]) {
  return (
    `A wide cinematic still from an animated Christmas movie: ${scene} ` +
    `All ${refs.length} characters together, each exactly once: ${refs
      .map((r, i) => `reference image ${i + 1} is ${r.name} (${r.role})`)
      .join("; ")}. Keep each character exactly as in their reference. ${SCENE_STYLE}`
  );
}

/** One chapter of the score's road map: when it plays and how big it is. */
export type ScoreSection = { from: number; to: number; energy: number; peak: number };

/** Score road map from the shots: title, then each chapter with its energy. */
export function scoreSections(
  shots: { chapter: number; duration: number; energy: number }[],
): ScoreSection[] {
  const out: ScoreSection[] = [{ from: 0, to: TITLE_SECONDS, energy: 1, peak: 1 }];
  let t = TITLE_SECONDS;
  for (const c of [1, 2, 3, 4, 5]) {
    const mine = shots.filter((s) => s.chapter === c);
    if (!mine.length) continue;
    const len = mine.reduce((a, s) => a + s.duration, 0);
    const energy = mine.reduce((a, s) => a + s.energy * s.duration, 0) / len;
    out.push({ from: t, to: t + len, energy, peak: Math.max(...mine.map((s) => s.energy)) });
    t += len;
  }
  return out;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const FEEL = [
  "",
  "hushed and intimate",
  "gentle and warm",
  "flowing and hopeful",
  "swelling",
  "soaring, full orchestra",
];

export function musicPrompt(answers: Answers, tone: string | undefined, sections?: ScoreSection[]) {
  const feel =
    tone === "funny"
      ? "playful and bouncy with comic pizzicato moments"
      : tone === "adventurous"
        ? "adventurous and soaring with a sense of wonder"
        : tone === "romantic"
          ? "romantic and tender"
          : "heartwarming and magical";
  const map = sections?.length
    ? " Structure, like a movie trailer score: " +
      sections
        .map((s, i) =>
          i === 0
            ? `${mmss(s.from)}-${mmss(s.to)} a quiet opening with celesta and sleigh bells`
            : `${mmss(s.from)}-${mmss(s.to)} ${FEEL[Math.round(s.energy)]}${s.peak >= 5 ? ", reaching its biggest peak" : ""}`,
        )
        .join("; ") +
      "; then a warm, full resolution that settles softly."
    : " Opens softly with celesta and sleigh bells, builds through warm strings and piano, " +
      "a lift in the middle, and ends warm and full at Christmas.";
  return (
    `Original orchestral Christmas film score for a short animated family movie, ${feel}, at a ` +
    `steady 120 BPM (half-time feel in the quiet passages) with a clear pulse.${map} ` +
    "Instrumental only, no vocals, no well-known melodies. " +
    `${branchOf(answers) === "partner" ? "" : "Child-friendly."}`
  ).trim();
}

export const SONG_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["style", "lyrics"],
  properties: {
    style: {
      type: "string",
      description: "Music style prompt, 60 to 250 characters: genre, mood, instruments, voice.",
    },
    lyrics: {
      type: "string",
      description:
        "Song lyrics, 300 to 560 characters in total, lines separated by \\n, with section tags " +
        "[verse] [chorus] [verse] [chorus] [outro].",
    },
  },
} as const;

export function songPrompt(answers: Answers) {
  const names = castOf(answers)
    .map((c) => displayName(answers, c.person))
    .join(", ");
  return {
    instructions:
      "You write short, singable, original Christmas songs for a personalised movie's end " +
      "credits. Use the names and real details from the answers. Simple rhymes, warm and " +
      "joyful, family-friendly, no existing song lyrics. Stay under 560 characters.",
    input: [
      `Song for "${posterTitle(answers)}". Characters: ${names}.`,
      "Answers:",
      ...storyBrief(answers).map((l) => `- ${l}`),
    ].join("\n"),
  };
}

export const BEDTIME_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "story"],
  properties: {
    title: { type: "string" },
    story: {
      type: "string",
      description: "The bedtime story, 550 to 750 words, in paragraphs separated by blank lines.",
    },
  },
} as const;

export function bedtimePrompt(answers: Answers, synopsis: string | null) {
  const child = peopleOf(answers).includes("child") ? joinNames(starsOf(answers)) : "the child";
  return {
    instructions:
      "You write calm, cosy bedtime stories to be read aloud to a child at Christmas. Slow " +
      "rhythm, soft repetition, gentle wonder, nothing scary. It ends with the child drifting " +
      "off to sleep. Use the names exactly.",
    input: [
      `A bedtime story starring ${child}, continuing the world of their Christmas movie "${posterTitle(answers)}".`,
      synopsis ? `Movie synopsis: ${synopsis}` : "",
      "Details from the family:",
      ...storyBrief(answers).map((l) => `- ${l}`),
    ].join("\n"),
  };
}

export const NARRATOR_VOICE = "fable";
export const NARRATOR_STYLE =
  "Warm, gentle storyteller reading a Christmas tale aloud: unhurried, smiling, soft wonder, " +
  "clear diction, natural pauses at commas.";

/** Who the movie is from and for, for the end credits. */
export function creditsOf(answers: Answers) {
  const cast = castOf(answers);
  const b = branchOf(answers);
  const giver =
    b === "grandchild"
      ? cast
          .filter((c) => c.person === "grandma" || c.person === "grandpa")
          .map((c) => displayName(answers, c.person))
          .join(" & ")
      : displayName(answers, "me");
  return {
    starring: cast.map((c) => displayName(answers, c.person)),
    from: giver,
    title: posterTitle(answers),
  };
}

/**
 * Who must be drawn in a shot: the script's list, plus anyone the action names. The model
 * sometimes names a person in the action but leaves them off the list, and the image model
 * then invents a stranger for them.
 */
export function castInShot(
  shot: Pick<ScriptShot, "characters" | "action" | "performance">,
  cast: { key: string; name: string }[],
): string[] {
  const named = cast
    .filter(({ name }) => {
      const n = name.trim();
      if (!n) return false;
      const re = new RegExp(
        `(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`,
        "iu",
      );
      return re.test(`${shot.action} ${shot.performance ?? ""}`);
    })
    .map((c) => c.key);
  const known = new Set(cast.map((c) => c.key));
  return [...new Set([...shot.characters.filter((k) => known.has(k)), ...named])];
}
