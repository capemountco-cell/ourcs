import type { Answers, Choice, Pronouns } from "./types";

/** Read a dot path ("names.partner") from the nested answers document. */
export function getAt(answers: Answers, path: string): unknown {
  let cur: unknown = answers;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Immutable write of a dot path. */
export function setAt(answers: Answers, path: string, value: unknown): Answers {
  const [head, ...rest] = path.split(".");
  if (head === undefined) return answers;
  if (rest.length === 0) return { ...answers, [head]: value };
  const child = answers[head];
  const base = child !== null && typeof child === "object" ? (child as Answers) : {};
  return { ...answers, [head]: setAt(base, rest.join("."), value) };
}

export function choiceValue(answers: Answers, path: string): string | undefined {
  const v = getAt(answers, path);
  if (v && typeof v === "object" && "value" in v) return (v as Choice).value;
  return undefined;
}

export function has(answers: Answers, path: string): boolean {
  return getAt(answers, path) !== undefined;
}

export function extrasOf(answers: Answers): string[] {
  const v = getAt(answers, "extras");
  return Array.isArray(v) ? (v as string[]).filter((x) => x !== "none") : [];
}

export const MAX_KIDS = 6;

/**
 * Grandchild branch: how many grandchildren star in the movie (1 to MAX_KIDS). The oldest
 * is the main "child"; the others are kid_0, kid_1, ... Other branches: always 1.
 */
export function grandkidsCount(answers: Answers): number {
  if (branchOf(answers) !== "grandchild") return 1;
  const n = Number(choiceValue(answers, "grandkids.count") ?? 1);
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX_KIDS, Math.floor(n))) : 1;
}

/** Children beyond the main one: extra grandchildren, or kids picked under "Who else". */
export function kidsCount(answers: Answers): number {
  // Grandchild drafts from before the count step still use the "Who else" kids.
  if (branchOf(answers) === "grandchild" && has(answers, "grandkids.count"))
    return grandkidsCount(answers) - 1;
  if (!extrasOf(answers).includes("kids")) return 0;
  const n = Number(choiceValue(answers, "kids.count") ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_KIDS, n)) : 0;
}

export function branchOf(answers: Answers) {
  const who = choiceValue(answers, "who_for");
  if (who === "boyfriend_husband" || who === "girlfriend_wife") return "partner" as const;
  if (who === "child") return "child" as const;
  if (who === "grandchild") return "grandchild" as const;
  return null;
}

const HE: Pronouns = { subj: "he", obj: "him", poss: "his", Subj: "He", Poss: "His" };
const SHE: Pronouns = { subj: "she", obj: "her", poss: "her", Subj: "She", Poss: "Her" };
const THEY: Pronouns = { subj: "they", obj: "them", poss: "their", Subj: "They", Poss: "Their" };

/** Pronouns of the movie's main subject. Partner: from step 1. Kids: from the gender step. */
export function pronounsOf(answers: Answers): Pronouns {
  const who = choiceValue(answers, "who_for");
  if (who === "boyfriend_husband") return HE;
  if (who === "girlfriend_wife") return SHE;
  const g = choiceValue(answers, "child.gender");
  if (g === "boy") return HE;
  if (g === "girl") return SHE;
  return THEY;
}

/** Persons (humans) who appear in the movie, in display order. */
export function peopleOf(answers: Answers): string[] {
  const branch = branchOf(answers);
  const kids = Array.from({ length: kidsCount(answers) }, (_, i) => `kid_${i}`);
  if (branch === "partner") return ["partner", "me", ...kids];
  if (branch === "child") return ["child", "me", ...kids];
  if (branch === "grandchild") {
    const from = choiceValue(answers, "from");
    const gp =
      from === "grandma" ? ["grandma"] : from === "grandpa" ? ["grandpa"] : ["grandma", "grandpa"];
    return ["child", ...gp, ...kids];
  }
  return [];
}

export function petsOf(answers: Answers): ("dog" | "cat")[] {
  const ex = extrasOf(answers);
  return (["dog", "cat"] as const).filter((p) => ex.includes(p));
}
