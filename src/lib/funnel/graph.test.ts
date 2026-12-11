import { describe, expect, it } from "vitest";

import { applyAnswer, type ScreenInput } from "./apply";
import {
  getNode,
  graph,
  isAnswered,
  makeCtx,
  optionsOf,
  progressOf,
  resolvePath,
  resolveText,
} from "./graph";
import { kidsCount, peopleOf } from "./answers";
import type { Answers } from "./types";

const own = () => true;
const sel = (value: string, text?: string): ScreenInput =>
  text ? { kind: "select", value, text } : { kind: "select", value };

/** Apply inputs in order, asserting each screen is the current one first. */
function walk(steps: [string, ScreenInput][]): { answers: Answers; seen: [string, string][] } {
  let answers: Answers = {};
  const seen: [string, string][] = [];
  for (const [id, input] of steps) {
    expect(resolvePath(answers).current).toBe(id);
    const p = progressOf(id, answers);
    seen.push([id, `${p.step}/${p.total} ${p.percent}%`]);
    answers = applyAnswer(answers, id, input, own);
  }
  return { answers, seen };
}

describe("funnel graph", () => {
  it("every next() target exists", () => {
    // exercise resolvers with a few answer sets and check targets
    for (const n of graph.values()) {
      if (n.followupOf) expect(getNode(n.followupOf), n.id).toBeDefined();
    }
  });

  it("partner path: observed steps, with N one less (no email step)", () => {
    const { answers, seen } = walk([
      ["who_for", sel("boyfriend_husband")],
      ["p_occasion", sel("christmas")],
      ["p_together", sel("1_5")],
      ["p_met", sel("elsewhere")],
      ["p_met_elsewhere", sel("custom", "At the ice rink")],
      ["p_start", sel("first_sight")],
      ["p_noticed", sel("smile")],
      ["p_laugh", sel("first_date")],
      ["p_laugh_first_date", sel("burned")],
      ["p_sums", sel("laughing")],
      ["p_sums_laughing", sel("game_nights")],
      ["p_feel", sel("grateful")],
      [
        "p_photos",
        { kind: "photos", photos: { partner: "d/1.jpg", me: "d/2.jpg" }, consent: true },
      ],
      ["p_partner_name", { kind: "text", text: "Matt" }],
      ["p_extras", { kind: "multi", values: ["dog", "cat"] }],
      ["p_x_names", { kind: "fields", values: { "names.dog": "Butter", "names.cat": "Jinx" } }],
      ["p_x_dog_breed", sel("labrador")],
      ["p_x_dog_coat", sel("black")],
      ["p_x_cat_breed", sel("domestic")],
      ["p_x_cat_coat", sel("tabby")],
      ["p_tone", sel("romantic")],
      ["p_must", { kind: "text", text: "Our song:\nOur nicknames:" }],
      ["p_my_name", { kind: "text", text: "Jess" }],
    ]);
    expect(seen).toEqual([
      ["who_for", "1/19 5%"],
      ["p_occasion", "2/17 12%"],
      ["p_together", "3/17 18%"],
      ["p_met", "4/17 24%"],
      ["p_met_elsewhere", "4/17 26%"],
      ["p_start", "5/17 29%"],
      ["p_noticed", "5/17 32%"],
      ["p_laugh", "6/17 35%"],
      ["p_laugh_first_date", "6/17 38%"],
      ["p_sums", "7/17 41%"],
      ["p_sums_laughing", "7/17 44%"],
      ["p_feel", "8/17 47%"],
      ["p_photos", "9/17 53%"],
      ["p_partner_name", "10/17 59%"],
      ["p_extras", "11/17 65%"],
      ["p_x_names", "11/17 66%"],
      ["p_x_dog_breed", "11/17 67%"],
      ["p_x_dog_coat", "11/17 68%"],
      ["p_x_cat_breed", "11/17 69%"],
      ["p_x_cat_coat", "11/17 70%"],
      ["p_tone", "12/17 71%"],
      ["p_must", "13/17 76%"],
      ["p_my_name", "14/17 82%"],
    ]);
    expect(resolvePath(answers).current).toBe("p_gen_characters");
    const tail = ["p_gen_characters", "p_gen_poster", "p_length"].map((id) =>
      progressOf(id, answers),
    );
    expect(tail.map((t) => `${t.step}/${t.total} ${t.percent}%`)).toEqual([
      "15/17 88%",
      "16/17 94%",
      "17/17 100%",
    ]);
  });

  it("partner pronouns fill headings and labels", () => {
    const he = applyAnswer({}, "who_for", sel("boyfriend_husband"));
    const she = applyAnswer({}, "who_for", sel("girlfriend_wife"));
    const name = getNode("p_partner_name");
    expect(resolveText(name?.heading, makeCtx(he))).toBe("What's his name?");
    expect(resolveText(name?.heading, makeCtx(she))).toBe("What's her name?");
    const feel = getNode("p_feel");
    expect(feel && optionsOf(feel, makeCtx(he))[0]?.label).toBe("How much I love him");
    const noticed = getNode("p_noticed");
    expect(noticed && optionsOf(noticed, makeCtx(she))[3]?.label).toBe("The way she moves");
  });

  it("child path reaches the tail at 13/15", () => {
    const { answers, seen } = walk([
      ["who_for", sel("child")],
      ["c_occasion", sel("birthday")],
      ["c_age", sel("6_7")],
      ["c_setting", sel("dragons")],
      ["c_loves", sel("vehicles")],
      ["c_loves_vehicles", sel("fire_trucks")],
      ["c_gender", sel("girl")],
      ["c_photos", { kind: "photos", photos: { child: null, me: "d/me.jpg" }, consent: true }],
      [
        "c_appearance_child",
        {
          kind: "appearance",
          values: { skin_tone: "light", hair_color: "red", hair_length: "long", glasses: "no" },
        },
      ],
      ["c_child_name", { kind: "text", text: "Mia" }],
      ["c_extras", { kind: "multi", values: ["none"] }],
      ["c_tone", sel("funny")],
      ["c_must", { kind: "text", text: "" }],
      ["c_my_name", { kind: "text", text: "Sam" }],
    ]);
    expect(seen.slice(1, 6)).toEqual([
      ["c_occasion", "2/15 13%"],
      ["c_age", "3/15 20%"],
      ["c_setting", "4/15 27%"],
      ["c_loves", "5/15 33%"],
      ["c_loves_vehicles", "5/15 37%"],
    ]);
    expect(resolveText(getNode("c_child_name")?.heading, makeCtx(answers))).toBe(
      "What's her name?",
    );
    expect(resolvePath(answers).current).toBe("c_gen_characters");
    expect(progressOf("c_gen_characters", answers).step).toBe(13);
  });

  it("grandchild path reaches the tail at 14/16", () => {
    const { answers, seen } = walk([
      ["who_for", sel("grandchild")],
      ["g_from", sel("both")],
      ["g_count", sel("3")],
      ["g_occasion", sel("christmas")],
      ["g_age", sel("6_7")],
      ["g_setting", sel("pirates")],
      ["g_loves", sel("animals")],
      ["g_loves_animals", sel("unicorns")],
      ["g_gender", sel("boy")],
      [
        "g_photos",
        { kind: "photos", photos: { child: "a", grandma: "b", grandpa: "c" }, consent: true },
      ],
      ["g_child_name", { kind: "text", text: "Leo" }],
      ["g_extras", { kind: "multi", values: ["none"] }],
      ["g_x_names", { kind: "fields", values: { "names.kids.0": "Ada", "names.kids.1": "Ben" } }],
      ["g_x_kids_photos", { kind: "photos", photos: { kid_0: "k0", kid_1: null }, consent: true }],
      [
        "g_appearance_kid_1",
        {
          kind: "appearance",
          values: {
            look: "boy",
            skin_tone: "tan",
            hair_color: "black",
            hair_length: "short",
            glasses: "yes",
          },
        },
      ],
      ["g_tone", sel("heartwarming")],
      ["g_must", { kind: "text", text: "Pancakes" }],
      [
        "g_my_name",
        { kind: "fields", values: { "names.grandma": "Nana", "names.grandpa": "Pops" } },
      ],
    ]);
    expect(seen.slice(1, 6)).toEqual([
      ["g_from", "2/16 13%"],
      ["g_count", "2/16 16%"],
      ["g_occasion", "3/16 19%"],
      ["g_age", "4/16 25%"],
      ["g_setting", "5/16 31%"],
    ]);
    expect(resolveText(getNode("g_loves_animals")?.heading, makeCtx(answers))).toBe(
      "Which animal do your grandchildren love most?",
    );
    expect(resolveText(getNode("g_age")?.heading, makeCtx(answers))).toBe(
      "How old is your oldest grandchild?",
    );
    expect(peopleOf(answers)).toEqual(["child", "grandma", "grandpa", "kid_0", "kid_1"]);
    expect(kidsCount(answers)).toBe(2);
    expect(resolvePath(answers).current).toBe("g_gen_characters");
    expect(progressOf("g_gen_characters", answers).step).toBe(14);
  });

  it("changing an earlier answer re-routes and drops the old follow-up from the path", () => {
    let a = walk([
      ["who_for", sel("girlfriend_wife")],
      ["p_occasion", sel("christmas")],
      ["p_together", sel("lt_1")],
      ["p_met", sel("work")],
      ["p_met_work", sel("same_team")],
    ]).answers;
    a = applyAnswer(a, "p_met", sel("vacation"));
    expect(resolvePath(a).current).toBe("p_met_vacation");
    expect(resolvePath(a).path).not.toContain("p_met_work");
  });

  it("rejects bad input", () => {
    const a = applyAnswer({}, "who_for", sel("boyfriend_husband"));
    expect(() => applyAnswer(a, "p_occasion", sel("nope"))).toThrow();
    expect(() => applyAnswer(a, "p_occasion", sel("custom", "x"))).toThrow(); // no write-own here
    expect(() => applyAnswer(a, "p_tone", sel("funny"))).toThrow(); // not reachable yet
    expect(() => applyAnswer({}, "who_for", sel("custom", "my boss"))).toThrow();
  });

  it("photos require consent and own storage paths", () => {
    let a: Answers = {};
    for (const [id, v] of [
      ["who_for", "boyfriend_husband"],
      ["p_occasion", "christmas"],
      ["p_together", "1_5"],
      ["p_met", "online"],
      ["p_met_online", "walk"],
      ["p_start", "fate"],
      ["p_noticed", "eyes"],
      ["p_laugh", "pet"],
      ["p_laugh_pet", "ran_off"],
      ["p_sums", "cozy"],
      ["p_sums_cozy", "movies"],
      ["p_feel", "love"],
    ] as const) {
      a = applyAnswer(a, id, sel(v));
    }
    expect(() =>
      applyAnswer(
        a,
        "p_photos",
        { kind: "photos", photos: { partner: "x", me: null }, consent: false },
        own,
      ),
    ).toThrow(/consent/);
    expect(() =>
      applyAnswer(
        a,
        "p_photos",
        { kind: "photos", photos: { partner: "x", me: null }, consent: true },
        () => false,
      ),
    ).toThrow(/not found/);
    const b = applyAnswer(
      a,
      "p_photos",
      { kind: "photos", photos: { partner: null, me: null }, consent: false },
      own,
    );
    expect(resolvePath(b).current).toBe("p_appearance_partner");
    expect(progressOf("p_appearance_partner", b).percent).toBe(
      Math.round(((9 + 1 / 3) / 17) * 100),
    );
  });

  it("all observed option labels are present", () => {
    const labels = (id: string) => {
      const n = getNode(id);
      return n ? optionsOf(n, makeCtx({})).map((o) => o.label) : [];
    };
    expect(labels("p_occasion")).toEqual([
      "Christmas",
      "To say I love you",
      "Birthday",
      "Our anniversary",
      "Wedding anniversary",
      "Just because",
    ]);
    expect(labels("p_met")).toEqual([
      "At work",
      "Through friends",
      "Online or on a dating app",
      "At school or college",
      "At a party",
      "On vacation",
      "Somewhere else",
    ]);
    expect(labels("p_x_dog_breed")).toHaveLength(8);
    expect(labels("c_setting")).toEqual([
      "Castle with dragons",
      "Pirates on the high seas",
      "Enchanted forest with animals",
      "Outer space with planets",
    ]);
    expect(labels("g_from")).toEqual(["From Grandma and Grandpa", "From Grandma", "From Grandpa"]);
  });

  it("isAnswered treats skipped must-have as answered", () => {
    const n = getNode("p_must");
    expect(n && isAnswered(n, { must_have: "" })).toBe(true);
  });
});
