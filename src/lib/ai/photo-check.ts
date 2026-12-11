/**
 * Photo check: right after a source photo uploads, a vision model says whether it will draw a
 * good character. It only advises; the customer can always use the photo anyway.
 */

export type PhotoIssue =
  "not_photo" | "no_face" | "several_people" | "face_hidden" | "face_small" | "dark_blurry";

export type PhotoFindings = {
  real_photo: boolean;
  people_count: number;
  face_visible: boolean;
  face_obscured: boolean;
  face_large_enough: boolean;
  too_dark_or_blurry: boolean;
};

export const PHOTO_CHECK_INSTRUCTIONS =
  "You check customer photos before they are turned into an animated character of one " +
  "person. Look only at photo quality and composition; never identify anyone or judge " +
  "looks. real_photo: false for drawings, cartoons, screenshots of apps or text. " +
  "people_count: people whose faces are clearly visible. face_visible: the main person's face " +
  "is in view. face_obscured: sunglasses, a mask, a hand, hair or a hat hides much of it. " +
  "face_large_enough: the face is at least about a tenth of the photo's height. " +
  "too_dark_or_blurry: the face is too dark, blurred or low-resolution to see features.";

export const photoCheckSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "real_photo",
    "people_count",
    "face_visible",
    "face_obscured",
    "face_large_enough",
    "too_dark_or_blurry",
  ],
  properties: {
    real_photo: { type: "boolean" },
    people_count: { type: "integer" },
    face_visible: { type: "boolean" },
    face_obscured: { type: "boolean" },
    face_large_enough: { type: "boolean" },
    too_dark_or_blurry: { type: "boolean" },
  },
} as const;

/** The one issue worth telling the customer about, most serious first; null when fine. */
export function issueOf(f: PhotoFindings): PhotoIssue | null {
  if (!f.real_photo) return "not_photo";
  if (!f.face_visible || f.people_count < 1) return "no_face";
  if (f.people_count > 1) return "several_people";
  if (f.face_obscured) return "face_hidden";
  if (!f.face_large_enough) return "face_small";
  if (f.too_dark_or_blurry) return "dark_blurry";
  return null;
}

/** "Grandma" → "Grandma's", "Me" → "your", "My grandchild" → "your grandchild's". */
function whose(label: string): string {
  const l = label.trim();
  if (/^me$/i.test(l)) return "your";
  if (/^my /i.test(l)) return `your ${l.slice(3)}'s`;
  return /s$/i.test(l) ? `${l}'` : `${l}'s`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Warning copy for one photo slot. */
export function issueCopy(issue: PhotoIssue, label: string): { title: string; body: string } {
  const w = whose(label);
  switch (issue) {
    case "not_photo":
      return {
        title: `${cap(w)} photo looks like a drawing or screenshot`,
        body: "We draw the characters from real photos. Please choose a real photo.",
      };
    case "no_face":
      return {
        title: `We can't see a face in ${w} photo`,
        body: "Choose a photo where the face is clearly in view.",
      };
    case "several_people":
      return {
        title: `${cap(w)} photo has more than one person in it`,
        body: "We might draw the wrong face. A close-up of just one person works best.",
      };
    case "face_hidden":
      return {
        title: `The face in ${w} photo is partly hidden`,
        body: "Sunglasses, hats or hands hide the face. Try one without them.",
      };
    case "face_small":
      return {
        title: `The face in ${w} photo is quite small`,
        body: "A closer photo, head and shoulders, makes the character look more like them.",
      };
    case "dark_blurry":
      return {
        title: `${cap(w)} photo is hard to see`,
        body: "A brighter, sharper photo works best. Daylight is ideal.",
      };
  }
}
