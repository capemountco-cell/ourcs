import {
  castInShot,
  MAX_SHOT,
  musicPrompt,
  normalizeScript,
  scoreSections,
  storySecondsFor,
  type ScriptShot,
} from "./production";
import type { Answers } from "../funnel/types";

const shot = (chapter: number, i: number, characters = ["me", "partner"]): ScriptShot => ({
  chapter,
  characters,
  setting: "rink",
  camera: "wide",
  action: `action ${i}`,
  narration: ` Line ${i}. `,
  duration: 6,
});

const chapters = [1, 2, 3, 4, 5].map((i) => ({ title: ` Chapter title ${i} ` }));

describe("normalizeScript", () => {
  it("trims a long script to the target length, never emptying a chapter", () => {
    const shots = [
      ...Array.from({ length: 30 }, (_, i) => shot(1, i)),
      ...[2, 3, 4, 5].map((c) => shot(c, 100 + c)),
    ];
    const s = normalizeScript({ chapters, shots }, 90, ["me", "partner"]);
    const total = s.shots.reduce((t, x) => t + x.duration!, 0);
    expect(total).toBeLessThanOrEqual(94);
    expect(total).toBeGreaterThanOrEqual(86);
    for (const c of [1, 2, 3, 4, 5]) expect(s.shots.some((x) => x.chapter === c)).toBe(true);
  });

  it("keeps durations in range and long enough for the line, narration optional", () => {
    const long = "one two three four five six seven eight nine ten eleven twelve";
    const shots: ScriptShot[] = [
      { ...shot(1, 0), duration: 2, narration: long },
      { ...shot(2, 1), duration: 40, narration: "" },
      { ...shot(3, 2), duration: 1, narration: "  " },
      ...[4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5].map((c, i) => shot(c, 10 + i)),
    ];
    const s = normalizeScript({ chapters, shots }, 90, ["me", "partner"]);
    expect(s.shots[0]!.duration).toBeGreaterThanOrEqual(6); // 12 words need 6 s
    expect(s.shots[1]!.duration).toBeLessThanOrEqual(MAX_SHOT);
    expect(s.shots[2]!.narration).toBe("");
    expect(s.shots.every((x) => x.duration! >= 2 && x.duration! <= MAX_SHOT)).toBe(true);
    expect(s.shots.every((x) => x.energy! >= 1 && x.energy! <= 5)).toBe(true);
  });

  it("cleans fields: clamps chapters, drops unknown cast, trims narration and titles", () => {
    const shots = Array.from({ length: 15 }, (_, i) => shot(i % 7, i, ["me", "stranger", "me"]));
    const s = normalizeScript({ chapters: chapters.slice(0, 3), shots }, 90, ["me", "partner"]);
    expect(s.shots.every((x) => x.chapter >= 1 && x.chapter <= 5)).toBe(true);
    expect(s.shots[0]!.characters).toEqual(["me"]);
    expect(s.shots[0]!.narration).toMatch(/^Line \d+\.$/);
    expect(s.chapters.map((c) => c.title)).toEqual([
      "Chapter title 1",
      "Chapter title 2",
      "Chapter title 3",
      "Chapter 4",
      "Chapter 5",
    ]);
    const order = s.shots.map((x) => x.chapter);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("rejects a script that is far too short", () => {
    const shots = Array.from({ length: 4 }, (_, i) => shot(1 + (i % 5), i));
    expect(() => normalizeScript({ chapters, shots }, 90, ["me"])).toThrow(/only 4 shots/);
  });

  it("knows the story seconds per length", () => {
    expect([storySecondsFor("90s"), storySecondsFor("120s"), storySecondsFor("180s")]).toEqual([
      90, 120, 180,
    ]);
  });
});

describe("score", () => {
  it("maps chapters to times after the title and names the peak", () => {
    const sec = scoreSections([
      { chapter: 1, duration: 10, energy: 1 },
      { chapter: 2, duration: 20, energy: 3 },
      { chapter: 5, duration: 8, energy: 5 },
    ]);
    expect(sec.map((x) => [x.from, x.to])).toEqual([
      [0, 6],
      [6, 16],
      [16, 36],
      [36, 44],
    ]);
    const p = musicPrompt({} as Answers, "romantic", sec);
    expect(p).toContain("0:36-0:44");
    expect(p).toContain("biggest peak");
    expect(p).toContain("120 BPM");
  });
});

describe("castInShot", () => {
  const cast = [
    { key: "me", name: "Jess" },
    { key: "partner", name: "Matt" },
    { key: "dog", name: "Butter" },
  ];
  it("adds people the action names", () => {
    expect(
      castInShot({ characters: ["partner"], action: "Matt turns and smiles toward Jess." }, cast),
    ).toEqual(["partner", "me"]);
  });
  it("matches whole names only and keeps listed ones", () => {
    expect(
      castInShot({ characters: ["dog"], action: "Matthew spreads butterscotch." }, cast),
    ).toEqual(["dog"]);
    expect(castInShot({ characters: [], action: "Butter's tail wags." }, cast)).toEqual(["dog"]);
  });
});
