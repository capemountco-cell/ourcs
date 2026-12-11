import { describe, expect, it } from "vitest";

import { child, family, partner, type Fixture } from "../../../fixtures/answers";
import { applyAnswer } from "../funnel/apply";
import { resolvePath } from "../funnel/graph";
import type { Answers } from "../funnel/types";
import { castOf, characterBrief, posterTitle, storyBrief } from "./brief";
import { characterPrompt, posterPrompt, storyPrompt } from "./prompts";

function answersOf(f: Fixture): Answers {
  let a: Answers = {};
  for (const [node, input] of f) {
    expect(resolvePath(a).current).toBe(node);
    a = applyAnswer(a, node, input);
  }
  return a;
}

describe("model briefs", () => {
  const p = answersOf(partner);
  const c = answersOf(child);

  it("fixtures complete the questions", () => {
    expect(resolvePath(p).current).toBe("p_gen_characters");
    expect(resolvePath(c).current).toBe("c_gen_characters");
    const f = answersOf(family);
    expect(castOf(f).map((m) => m.person)).toEqual(["partner", "me", "kid_0", "dog", "cat"]);
  });

  it("casts and titles", () => {
    expect(castOf(p).map((m) => m.person)).toEqual(["partner", "me", "dog"]);
    expect(posterTitle(p)).toBe("Matt & Jess");
    expect(posterTitle(c)).toBe("Mia's Christmas");
  });

  it("story brief uses labels and the user's own words", () => {
    const b = storyBrief(p).join("\n");
    expect(b).toContain("At the ice rink");
    expect(b).toContain("Our nicknames: Bear and Bee");
    expect(b).not.toMatch(/undefined|\[object/);
    expect(b).not.toContain("first_sight"); // ids become labels
  });

  it("character briefs describe role, gender and appearance", () => {
    expect(characterBrief(p, "partner")).toBe(
      "an adult man; light skin tone, short-length brown hair, has a beard",
    );
    expect(characterBrief(p, "me")).toContain("a woman");
    expect(characterBrief(p, "me")).toContain("wears glasses");
    expect(characterBrief(p, "dog")).toBe("a dog (black coat, Labrador)");
    expect(characterBrief(c, "child")).toBe(
      "a girl (about 6-7 years old); light skin tone, long-length red hair",
    );
  });

  it("prompts carry names and exact title text", () => {
    const { input } = storyPrompt(p, castOf(p));
    expect(input).toContain('Title: "Matt & Jess"');
    expect(input).toContain("- Butter: a dog");
    expect(characterPrompt(p, { person: "dog", kind: "dog" }, 2, false)).toContain("sitting");
    expect(characterPrompt(p, { person: "partner", kind: "human" }, 0, true)).toContain(
      "Keep the likeness",
    );
    const poster = posterPrompt({
      title: "Matt & Jess",
      tagline: "Based on a true story",
      scene: "S.",
      cast: [
        { name: "Matt", kind: "human", role: "an adult man" },
        { name: "Jess", kind: "human", role: "a woman" },
        { name: "Butter", kind: "dog", role: "a dog" },
      ],
    });
    expect(poster).toContain('reads exactly "Matt & Jess"');
    expect(poster).toContain("Exactly 3 characters appear together, 2 people and 1 animal");
    expect(poster).toContain("reference image 3 is Butter (a dog)");
  });
});
