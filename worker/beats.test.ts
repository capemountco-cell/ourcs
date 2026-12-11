import { beatGrid, snap } from "./beats";

/** Clicks at `bpm` starting at `first` seconds, over quiet noise. */
function clicks(bpm: number, first: number, seconds: number, rate = 22050) {
  const s = new Float32Array(seconds * rate);
  let seed = 1;
  for (let i = 0; i < s.length; i++) {
    seed = (seed * 16807) % 2147483647;
    s[i] = ((seed / 2147483647) * 2 - 1) * 0.01;
  }
  for (let t = first; t < seconds; t += 60 / bpm) {
    const at = Math.round(t * rate);
    for (let i = 0; i < 400 && at + i < s.length; i++) s[at + i]! += Math.exp(-i / 80) * 0.8;
  }
  return s;
}

describe("beatGrid", () => {
  it("finds tempo and phase of a steady pulse", () => {
    const g = beatGrid(clicks(120, 0.25, 40), 22050)!;
    expect(g.bpm).toBeGreaterThan(117);
    expect(g.bpm).toBeLessThan(123);
    const err = Math.abs(((g.offset - 0.25 + g.period / 2) % g.period) - g.period / 2);
    expect(err).toBeLessThan(0.05);
  });

  it("finds a slower tempo", () => {
    const g = beatGrid(clicks(90, 0.1, 40), 22050)!;
    expect(g.bpm).toBeGreaterThan(87);
    expect(g.bpm).toBeLessThan(93);
  });

  it("gives up on noise", () => {
    expect(beatGrid(clicks(120, 999, 40), 22050)).toBeNull(); // no clicks at all
  });
});

describe("snap", () => {
  const g = { period: 0.5, offset: 0.1, bpm: 120, confidence: 1 };
  it("moves a cut to the nearest beat", () => {
    expect(snap(g, 10.27, 5, 10.27)).toBeCloseTo(10.1);
    expect(snap(g, 10.4, 5, 10.4)).toBeCloseTo(10.6);
  });
  it("never cuts before the minimum (narration still playing)", () => {
    expect(snap(g, 10.27, 10.2, 10.27)).toBeCloseTo(10.6);
  });
  it("leaves cuts alone without a grid", () => {
    expect(snap(null, 7.3, 5, 7.3)).toBe(7.3);
  });
});

describe("slow pulse", () => {
  it("cuts a 60 BPM ballad on its eighth notes", () => {
    const g = beatGrid(clicks(60, 0.3, 60), 22050)!;
    expect(g.bpm).toBeGreaterThan(117);
    expect(g.bpm).toBeLessThan(123);
    const err = Math.abs(((g.offset - 0.3 + g.period / 2) % g.period) - g.period / 2);
    expect(err).toBeLessThan(0.05);
  });
});
