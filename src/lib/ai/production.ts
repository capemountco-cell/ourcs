// Prompts and schemas for the post-purchase pipeline (script, keyframes, motion, music,
// song, bedtime story) and the pre-purchase hero still. Pure, so it is unit-tested and
// shared by the edge function and the acceptance script.

import { branchOf, peopleOf } from "../funnel/answers";
import type { Answers } from "../funnel/types";
import { LENGTHS, type Length } from "../pricing";
import {
  castOf,
  characterBrief,
  displayName,
  posterTitle,
  storyBrief,
  type CastMember,
} from "./brief";

/** Every shot is this long; the script is sized to it (90s = 15 shots). */
export const SHOT_SECONDS = 6;

export const SCENE_STYLE =
  "Stylised 3D animated family-feature-film look, the same style as the character references: " +
  "soft global illumination, warm cosy Christmas colour (deep evergreen, navy night skies, " +
  "warm cream lights, touches of gold and red), gentle depth of field. Wide 16:9 cinematic " +
  "frame. No text, letters, captions, signs, logos or watermarks anywhere.";

export type StoryChapter = { title: string; quote: string; beat: string };

export type ScriptShot = {
  chapter: number;
  characters: string[];
  setting: string;
  camera: string;
  action: string;
  narration: string;
};
export type Script = { chapters: { title: string }[]; shots: ScriptShot[] };

export function shotsFor(length: Length): number {
  return LENGTHS.find((l) => l.id === length)?.shots ?? 15;
}

/** Strict JSON schema for the script; the shot count is enforced after the call. */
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
          required: ["chapter", "characters", "setting", "camera", "action", "narration"],
          properties: {
            chapter: { type: "integer", description: "1 to 5" },
            characters: {
              type: "array",
              description: "Cast keys visible in the shot (may be empty for an establishing shot).",
              items: { type: "string", enum: cast },
            },
            setting: { type: "string", description: "Where, time of day, weather; one sentence." },
            camera: { type: "string", description: "Shot size and camera move, a few words." },
            action: {
              type: "string",
              description: "What visibly happens in the shot; simple, animatable motion.",
            },
            narration: {
              type: "string",
              description: `Narrator line for this ${SHOT_SECONDS}-second shot, 9 to 14 words.`,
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

const SCRIPT_RULES = (n: number) =>
  [
    `Write exactly ${n} shots of ${SHOT_SECONDS} seconds each, spread over 5 chapters ` +
      `(roughly ${Math.round(n / 5)} shots per chapter), in story order.`,
    "Each shot is one simple, continuous moment an animator can make from a single still: one " +
      "setting, one clear action, gentle camera. No cuts inside a shot, no text on screen.",
    "Narration is a warm storyteller voice, past tense, 9 to 14 words per shot so it fits " +
      `${SHOT_SECONDS} seconds. Use the names. Chapter 5 ends on Christmas with the feeling asked for.`,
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
  const n = shotsFor(o.length);
  const instructions =
    "You are the screenwriter of a short personalised animated Christmas movie. " + SCRIPT_RULES(n);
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
  return { instructions, input, schema: scriptSchema(cast.map((c) => c.person)), shots: n };
}

/** Revision: rewrite only the chapters with a change request, keep the rest word for word. */
export function revisionPrompt(o: {
  answers: Answers;
  length: Length;
  previous: Script;
  requests: Record<number, string>;
}) {
  const cast = castOf(o.answers);
  const n = shotsFor(o.length);
  const asks = Object.entries(o.requests)
    .filter(([, t]) => t.trim())
    .map(([ch, t]) => `- Chapter ${ch}: ${t.trim()}`);
  const instructions =
    "You revise the script of a short personalised animated Christmas movie. Apply the " +
    "customer's change requests to their chapters. Copy every other chapter's title and shots " +
    "exactly as they are. " +
    SCRIPT_RULES(n);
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
  return { instructions, input, schema: scriptSchema(cast.map((c) => c.person)), shots: n };
}

/** Make the model's script fit: exactly n shots, chapters 1..5, known cast only. */
export function normalizeScript(s: Script, n: number, cast: string[]): Script {
  const known = new Set(cast);
  let shots = s.shots
    .filter((x) => x.narration?.trim() && x.action?.trim())
    .map((x) => ({
      ...x,
      chapter: Math.min(5, Math.max(1, Math.round(x.chapter))),
      characters: [...new Set(x.characters.filter((c) => known.has(c)))],
      narration: x.narration.trim(),
    }))
    .sort((a, b) => a.chapter - b.chapter);
  if (shots.length > n) {
    // Drop from the longest chapters first, never emptying one.
    while (shots.length > n) {
      const counts = [1, 2, 3, 4, 5].map((c) => shots.filter((x) => x.chapter === c).length);
      const ch = counts.indexOf(Math.max(...counts)) + 1;
      const idx = shots.map((x) => x.chapter).lastIndexOf(ch);
      shots = shots.filter((_, i) => i !== idx);
    }
  }
  if (shots.length < n * 0.8) throw new Error(`script has ${shots.length} of ${n} shots`);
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
      ? "A gift from grandparents to their grandchild."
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
  return (
    `A frame from an animated Christmas movie. Setting: ${shot.setting} ` +
    `Camera: ${shot.camera}. Moment: ${shot.action} ${list} ${SCENE_STYLE}`
  );
}

/** Motion prompt for the image-to-video model. */
export function motionPrompt(shot: ScriptShot) {
  return (
    `${shot.action} Camera: ${shot.camera}. Smooth, gentle, natural motion; characters keep ` +
    `their exact look; stylised 3D animated family film; soft falling snow where outdoors. ` +
    `No text, no new characters, no sudden cuts.`
  );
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

export function musicPrompt(answers: Answers, tone: string | undefined) {
  const feel =
    tone === "funny"
      ? "playful and bouncy with comic pizzicato moments"
      : tone === "adventurous"
        ? "adventurous and soaring with a sense of wonder"
        : tone === "romantic"
          ? "romantic and tender"
          : "heartwarming and magical";
  return (
    `Original orchestral Christmas film score for a short animated family movie, ${feel}. ` +
    "Opens softly with celesta and sleigh bells, builds through warm strings and piano, " +
    "a lift in the middle, and ends warm and full at Christmas. Instrumental only, no vocals, " +
    `no well-known melodies. ${branchOf(answers) === "partner" ? "" : "Child-friendly."}`.trim()
  );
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
  const child = peopleOf(answers).includes("child") ? displayName(answers, "child") : "the child";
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
  shot: Pick<ScriptShot, "characters" | "action">,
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
      return re.test(shot.action);
    })
    .map((c) => c.key);
  const known = new Set(cast.map((c) => c.key));
  return [...new Set([...shot.characters.filter((k) => known.has(k)), ...named])];
}
