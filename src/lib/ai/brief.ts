// Turns the funnel answers into plain text for the models: a story brief (every
// question the user answered, with the label they picked) and one description per
// character. Pure functions, shared by the edge function and tests.

import {
  branchOf,
  choiceValue,
  getAt,
  grandkidsCount,
  peopleOf,
  petsOf,
  pronounsOf,
} from "../funnel/answers";
import { fieldsOf, getNode, makeCtx, optionsOf, resolvePath, resolveText } from "../funnel/graph";
import type { Answers, Choice, FunnelNode } from "../funnel/types";

export type CastMember = { person: string; kind: "human" | "dog" | "cat" };

export function castOf(answers: Answers): CastMember[] {
  return [
    ...peopleOf(answers).map((person) => ({ person, kind: "human" as const })),
    ...petsOf(answers).map((p) => ({ person: p, kind: p })),
  ];
}

const FALLBACK_NAMES: Record<string, string> = {
  partner: "Partner",
  me: "You",
  child: "Child",
  grandma: "Grandma",
  grandpa: "Grandpa",
  dog: "Dog",
  cat: "Cat",
};

export function displayName(answers: Answers, person: string): string {
  const n = (k: string) => {
    const v = getAt(answers, `names.${k}`);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  if (person.startsWith("kid_")) return n(`kids.${person.slice(4)}`) ?? "Child";
  return n(person) ?? FALLBACK_NAMES[person] ?? person;
}

/** "A", "A & B", "A, B & C". */
export function joinNames(names: string[]): string {
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/** The movie's child stars: the main child plus, for grandparents, the other grandchildren. */
export function starsOf(answers: Answers): string[] {
  const n = branchOf(answers) === "grandchild" ? grandkidsCount(answers) : 1;
  return [
    displayName(answers, "child"),
    ...Array.from({ length: n - 1 }, (_, i) => displayName(answers, `kid_${i}`)),
  ];
}

/** "{A} & {B}" for couples and grandparents, "{Child}'s Christmas" for kids. */
export function posterTitle(answers: Answers): string {
  const b = branchOf(answers);
  const name = (p: string) => displayName(answers, p);
  if (b === "partner") return `${name("partner")} & ${name("me")}`;
  if (b === "grandchild") {
    const from = choiceValue(answers, "from");
    const gp = from === "grandpa" ? name("grandpa") : name("grandma");
    const kids = starsOf(answers);
    if (kids.length > 3) return `${gp} & the Grandkids`;
    return joinNames([...kids, gp]);
  }
  return `${name("child")}'s Christmas`;
}

/** Label of a select answer at `path` for `node`, or the user's own words. */
function choiceLabel(node: FunnelNode, answers: Answers, value: unknown): string | undefined {
  const ctx = makeCtx(answers);
  const label = (id: string) => {
    const o = optionsOf(node, ctx).find((x) => x.id === id);
    return o ? resolveText(o.label, ctx) : id;
  };
  if (value && typeof value === "object" && "value" in value) {
    const c = value as Choice;
    return c.value === "custom" ? c.text?.trim() || undefined : label(c.value);
  }
  if (Array.isArray(value)) return value.map((v) => label(String(v))).join(", ") || undefined;
  if (typeof value === "string") return value.trim() || undefined;
  return undefined;
}

const SKIP_TYPES = new Set(["tail", "photo_slots", "appearance"]);

/** Every answered question on the user's path as "Question — answer" lines. */
export function storyBrief(answers: Answers): string[] {
  const ctx = makeCtx(answers);
  const lines: string[] = [];
  for (const id of resolvePath(answers).path) {
    const n = getNode(id);
    if (!n || SKIP_TYPES.has(n.type)) continue;
    const q = resolveText(n.heading, ctx);
    if (n.type === "multi_text") {
      const vals = fieldsOf(n, ctx)
        .map((f) => [resolveText(f.label, ctx), getAt(answers, f.key)] as const)
        .filter(([, v]) => typeof v === "string" && v.trim())
        .map(([l, v]) => `${l}: ${String(v).trim()}`);
      if (vals.length) lines.push(`${q} — ${vals.join("; ")}`);
      continue;
    }
    const a = choiceLabel(n, answers, getAt(answers, n.writes ?? ""));
    if (a) lines.push(`${q} — ${a}`);
  }
  return lines;
}

const AGE_WORDS: Record<string, string> = {
  le_3: "a toddler (about 2-3 years old)",
  "4_5": "a young child (about 4-5 years old)",
  "6_7": "a child (about 6-7 years old)",
  "8_10": "a child (about 8-10 years old)",
  "11_17": "a teenager (about 11-17 years old)",
  adult: "a young adult",
};

function appearanceLine(answers: Answers, person: string): string | undefined {
  const a = getAt(answers, `appearance.${person}`) as Record<string, string> | undefined;
  if (!a) return undefined;
  const parts: string[] = [];
  const word = (s: string) => s.replace(/_/g, " ");
  if (a["skin_tone"]) parts.push(`${word(a["skin_tone"])} skin tone`);
  if (a["hair_length"] === "none") parts.push("shaved head or bald");
  else if (a["hair_color"])
    parts.push(
      `${a["hair_length"] ? `${word(a["hair_length"])}-length ` : ""}${word(a["hair_color"])} hair`,
    );
  if (a["glasses"] === "yes") parts.push("wears glasses");
  if (a["facial_hair"] && a["facial_hair"] !== "none")
    parts.push(`has a ${word(a["facial_hair"])}`);
  return parts.length ? parts.join(", ") : undefined;
}

/** Who this person is, as far as the answers tell: role, gender, age. */
function identity(answers: Answers, person: string): string {
  const branch = branchOf(answers);
  const look = (getAt(answers, `appearance.${person}`) as Record<string, string> | undefined)?.[
    "look"
  ];
  const childAge = AGE_WORDS[choiceValue(answers, "child.age") ?? ""] ?? "a child";
  if (person === "grandma") return "a grandmother";
  if (person === "grandpa") return "a grandfather";
  if (person === "partner") {
    const p = pronounsOf(answers).subj;
    return p === "he" ? "an adult man" : p === "she" ? "an adult woman" : "an adult";
  }
  if (person === "child") {
    const g = choiceValue(answers, "child.gender");
    const kid = g === "boy" ? "boy" : g === "girl" ? "girl" : "child";
    const line = childAge.replace(/\bchild\b/, kid);
    return branch === "grandchild" && grandkidsCount(answers) > 1
      ? `${line}, the oldest grandchild`
      : line;
  }
  if (person === "me") {
    const who = look === "man" ? "a man" : look === "woman" ? "a woman" : "an adult";
    return branch === "child" ? `${who}, the child's parent` : `${who}, an adult`;
  }
  if (person.startsWith("kid_")) {
    const kid = look === "boy" ? "a boy" : look === "girl" ? "a girl" : "a child";
    return branch === "grandchild" && grandkidsCount(answers) > 1 ? `${kid}, a grandchild` : kid;
  }
  return "a person";
}

function petLine(answers: Answers, pet: "dog" | "cat", node: string): string {
  const n = getNode(node);
  const breed = n ? choiceLabel(n, answers, getAt(answers, `${pet}.breed`)) : undefined;
  const coatNode = getNode(node.replace("breed", "coat"));
  const coat = coatNode ? choiceLabel(coatNode, answers, getAt(answers, `${pet}.coat`)) : undefined;
  return [
    coat ? `${coat.toLowerCase()} coat` : undefined,
    breed && !/mixed|other|not sure/i.test(breed) ? breed : undefined,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Text description of one character for the image model. With a photo, this only
 * adds what the photo can't show (role, age); without one it is the whole brief.
 */
export function characterBrief(answers: Answers, person: string): string {
  const prefix = { partner: "p_", child: "c_", grandchild: "g_" }[branchOf(answers) ?? "partner"];
  if (person === "dog" || person === "cat") {
    const extra = petLine(answers, person, `${prefix}x_${person}_breed`);
    return `a ${person}${extra ? ` (${extra})` : ""}`;
  }
  const look = appearanceLine(answers, person);
  return [identity(answers, person), look].filter(Boolean).join("; ");
}
