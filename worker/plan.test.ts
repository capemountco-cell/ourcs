import { plan, spread, videoKbps, wrap } from "./plan";

describe("plan", () => {
  const shots = [
    { idx: 1, chapter: 1, clipSeconds: 6, narrationSeconds: 7 },
    { idx: 0, chapter: 1, clipSeconds: 6.04, narrationSeconds: 3 },
    { idx: 2, chapter: 2, clipSeconds: null, narrationSeconds: null },
  ];

  it("orders shots, holds a shot for long narration and marks chapter edges", () => {
    const p = plan({ shots, shotSeconds: 6, letter: null, songSeconds: null });
    const s = p.segments.filter((x) => x.kind === "shot");
    expect(s.map((x) => x.idx)).toEqual([0, 1, 2]);
    expect(s[0]).toMatchObject({ start: 6, seconds: 6.04, chapterStart: true, chapterEnd: false });
    expect(s[1]).toMatchObject({ seconds: 8, chapterEnd: true, narrationAt: 12.44 });
    expect(s[2]).toMatchObject({ seconds: 6, chapterStart: true, narrationAt: null });
    expect(p.creditsAt).toBe(26.04);
    expect(p.total).toBe(40.04); // 14 s of credits without a song
  });

  it("adds the letter before the credits and sizes credits to the song", () => {
    const p = plan({
      shots,
      shotSeconds: 6,
      letter: { text: "Dear you", audioSeconds: 12 },
      songSeconds: 120,
    });
    const letter = p.segments.find((x) => x.kind === "letter")!;
    expect(letter).toMatchObject({ start: 26.04, seconds: 14.5, audioAt: 27.04 });
    expect(p.creditsAt).toBe(40.54);
    expect(p.total).toBe(70.54); // credits capped at 30 s
  });

  it("gives a silent letter reading time", () => {
    const p = plan({
      shots,
      shotSeconds: 6,
      letter: { text: "x".repeat(280), audioSeconds: null },
      songSeconds: null,
    });
    expect(p.segments.find((x) => x.kind === "letter")).toMatchObject({
      seconds: 22.5,
      audioAt: null,
    });
  });
});

describe("helpers", () => {
  it("spreads items over pages in order", () => {
    const g = spread([1, 2, 3, 4, 5, 6, 7], 3);
    expect(g.flat()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(g).toHaveLength(3);
    expect(spread([1, 2], 12)).toEqual([[1], [2]]);
  });

  it("wraps words and keeps paragraphs", () => {
    expect(wrap("one two three four\nfive", 9)).toEqual(["one two", "three", "four", "five"]);
  });

  it("keeps the 1080p file under the upload limit", () => {
    const limit = 50 * 1024 * 1024;
    expect(videoKbps(100, limit, 8000)).toBe(3666);
    expect(videoKbps(20, limit, 8000)).toBe(8000);
    const k = videoKbps(220, limit, 8000);
    expect(((k + 192) * 220 * 1000) / 8).toBeLessThan(limit);
  });
});
