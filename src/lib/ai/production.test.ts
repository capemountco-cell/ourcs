import { castInShot, normalizeScript, shotsFor, type ScriptShot } from "./production";

const shot = (chapter: number, i: number, characters = ["me", "partner"]): ScriptShot => ({
  chapter,
  characters,
  setting: "rink",
  camera: "wide",
  action: `action ${i}`,
  narration: ` Line ${i}. `,
});

const chapters = [1, 2, 3, 4, 5].map((i) => ({ title: ` Chapter title ${i} ` }));

describe("normalizeScript", () => {
  it("trims to the shot count from the longest chapters, never emptying one", () => {
    const shots = [
      ...Array.from({ length: 8 }, (_, i) => shot(1, i)),
      ...[2, 3, 4, 5].map((c) => shot(c, 10 + c)),
    ];
    const s = normalizeScript({ chapters, shots }, 10, ["me", "partner"]);
    expect(s.shots).toHaveLength(10);
    for (const c of [1, 2, 3, 4, 5]) expect(s.shots.some((x) => x.chapter === c)).toBe(true);
    expect(s.shots.filter((x) => x.chapter === 1)).toHaveLength(6);
  });

  it("cleans fields: clamps chapters, drops unknown cast, trims narration and titles", () => {
    const shots = Array.from({ length: 15 }, (_, i) => shot(i % 7, i, ["me", "stranger", "me"]));
    const s = normalizeScript({ chapters: chapters.slice(0, 3), shots }, 15, ["me", "partner"]);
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
    // Sorted by chapter for the timeline.
    const order = s.shots.map((x) => x.chapter);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("rejects a script that is far too short", () => {
    const shots = Array.from({ length: 10 }, (_, i) => shot(1 + (i % 5), i));
    expect(() => normalizeScript({ chapters, shots }, 15, ["me"])).toThrow(/10 of 15/);
  });

  it("knows the shot count per length", () => {
    expect([shotsFor("90s"), shotsFor("120s"), shotsFor("180s")]).toEqual([15, 20, 30]);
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
