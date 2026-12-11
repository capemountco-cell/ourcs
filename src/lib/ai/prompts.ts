// Prompt text for the story, character and poster calls. Pure; see docs/flow-spec.md §9
// for the target look.

import { branchOf, grandkidsCount } from "../funnel/answers";
import type { Answers } from "../funnel/types";
import { characterBrief, displayName, posterTitle, storyBrief, type CastMember } from "./brief";

export const CHARACTER_STYLE =
  "Fully stylised 3D animated family-film character (not photorealistic): slightly larger head " +
  "and eyes, smooth simplified skin, soft rounded shapes, warm and appealing, soft global " +
  "illumination. Full body from head to shoes, standing, three-quarter front view, relaxed " +
  "friendly pose, gentle smile. Plain pure white background with a soft contact shadow under " +
  "the feet. No text, no logos, no props, no other characters.";

export const PET_STYLE =
  "Stylised 3D animated feature-film animal character, warm and appealing, soft global " +
  "illumination. Full body, sitting, front-facing, friendly expression. Plain pure white " +
  "background with a soft contact shadow. No text, no props, no other animals or people.";

/** Winter outfits, handed out in order so the cast doesn't match. */
const OUTFITS = [
  "a shearling coat over a cosy knit sweater, a striped scarf and winter boots",
  "a quilted parka over a cable-knit sweater, jeans and lace-up boots",
  "a wool peacoat with a chunky knit scarf, gloves and ankle boots",
  "a puffer jacket with a knitted beanie, mittens and snow boots",
  "a long camel coat, a turtleneck sweater and leather boots",
  "a red duffle coat with toggles, a knit hat and wellies",
];

export function characterPrompt(
  answers: Answers,
  member: CastMember,
  index: number,
  fromPhoto: boolean,
) {
  const brief = characterBrief(answers, member.person);
  if (member.kind !== "human") {
    return fromPhoto
      ? `Turn the ${member.kind} in the photo into an animated movie character. Keep its breed, ` +
          `coat colour and markings exactly. It is ${brief}. Optional festive touch: a red collar ` +
          `or small knitted scarf. ${PET_STYLE}`
      : `An animated movie character: ${brief}. Optional festive touch: a red collar or small ` +
          `knitted scarf. ${PET_STYLE}`;
  }
  const outfit = OUTFITS[index % OUTFITS.length];
  return fromPhoto
    ? `Turn the person in the reference photos into an animated movie character. Keep the likeness: ` +
        `face shape, skin tone, hair colour, hairstyle and length, facial hair, glasses and smile ` +
        `must match the photo, translated into the animated style. Use only the person's appearance ` +
        `from the photo, not the clothes or background. ` +
        `This character is ${brief}. Outfit: ${outfit}. ${CHARACTER_STYLE}`
    : `An animated movie character: ${brief}. Outfit: ${outfit}. ${CHARACTER_STYLE}`;
}

export const DESCRIBE_PHOTO_INSTRUCTIONS =
  "You help an illustrator draw a cartoon version of the person in the photo. Describe only " +
  "visible appearance in one plain sentence: approximate age group, gender presentation, skin " +
  "tone, hair colour, hair length and style, facial hair, glasses, build. Do not guess names, " +
  "identity, ethnicity labels or anything not visible. If there is no clear person, say " +
  '"unclear".';

/** Structured story outline. Chapter quotes come from the user's own answers. */
export const STORY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tagline", "synopsis", "chapters", "poster_scene"],
  properties: {
    tagline: { type: "string", description: "Poster tagline, at most 6 words." },
    synopsis: {
      type: "string",
      description: "Two short paragraphs separated by a blank line, about 120 words in total.",
    },
    chapters: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "quote", "beat"],
        properties: {
          title: { type: "string", description: "Chapter title, at most 7 words." },
          quote: {
            type: "string",
            description:
              "A few words taken from the user's answers that this chapter is built on, or empty.",
          },
          beat: { type: "string", description: "One or two sentences of what happens." },
        },
      },
    },
    poster_scene: {
      type: "string",
      description:
        "One sentence: a festive winter scene where the whole cast appears together, for the poster.",
    },
  },
} as const;

export type StoryOutline = {
  tagline: string;
  synopsis: string;
  chapters: { title: string; quote: string; beat: string }[];
  poster_scene: string;
};

export function storyPrompt(answers: Answers, cast: CastMember[]) {
  const branch = branchOf(answers);
  const who =
    branch === "partner"
      ? "a couple, as a gift from one partner to the other"
      : branch === "grandchild"
        ? grandkidsCount(answers) > 1
          ? `${grandkidsCount(answers)} grandchildren, as a gift from their grandparents`
          : "a grandchild, as a gift from their grandparents"
        : "a child, as a gift from their parent";
  const castLines = cast.map(
    (c) => `- ${displayName(answers, c.person)}: ${characterBrief(answers, c.person)}`,
  );
  const instructions =
    "You write outlines for short personalised animated Christmas movies (90 seconds to 3 " +
    "minutes, five chapters, narrated). Make it warm, specific and family-friendly. Build every " +
    "chapter on details the customer gave; never invent facts about real people beyond gentle " +
    "festive story beats. Use the names exactly as given. American English. Chapter 1 opens the " +
    "story; chapter 5 ends at Christmas with the feeling the customer asked for.";
  const input = [
    `This movie is for ${who}. Title: "${posterTitle(answers)}".`,
    "",
    "Cast:",
    ...castLines,
    "",
    "The customer's answers:",
    ...storyBrief(answers).map((l) => `- ${l}`),
  ].join("\n");
  return { instructions, input };
}

export type PosterMember = { name: string; kind: "human" | "dog" | "cat"; role: string };

export function posterPrompt(o: {
  title: string;
  tagline: string;
  scene: string;
  cast: PosterMember[];
}) {
  const people = o.cast.filter((c) => c.kind === "human").length;
  const animals = o.cast.length - people;
  const count = [
    people ? `${people} ${people === 1 ? "person" : "people"}` : "",
    animals ? `${animals} ${animals === 1 ? "animal" : "animals"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const list = o.cast.map((c, i) => `reference image ${i + 1} is ${c.name} (${c.role})`).join("; ");
  return (
    `A cinematic animated-movie poster, portrait. ${o.scene} ` +
    `Exactly ${o.cast.length} characters appear together, ${count}, each exactly once: ${list}. ` +
    `Keep each character's look exactly as in their reference image (face, hair, outfit, ` +
    `colours, species and markings). Do not add or swap any character. ` +
    `Snowy village at dusk with warm window lights and gentle snowfall. ` +
    `Big glossy 3D title text at the top that reads exactly "${o.title}". ` +
    `Below it, in a smaller elegant script, exactly "${o.tagline}". ` +
    `No other words anywhere in the image: no signs, banners, shop names or song titles, no credits ` +
    `block, no logos. Same stylised 3D animated look as the references.`
  );
}
