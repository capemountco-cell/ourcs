import { models, replicateEstimate } from "./models";

describe("replicateEstimate", () => {
  const m = models(() => undefined);
  it("uses Seedance 1 Pro at 1080p by default", () => {
    expect(m.i2v).toBe("bytedance/seedance-1-pro");
    expect(m.i2vResolution).toBe("1080p");
  });
  it("prices clips, score and song per length", () => {
    const est = (storySeconds: number, addons: string[] = []) =>
      replicateEstimate({ storySeconds, addons, ...m });
    expect(est(90)).toBe(14.59); // 90 s × $0.15 + 136 s of score × $0.008
    expect(est(90, ["song"])).toBe(14.62);
    expect(est(120)).toBe(19.33);
    expect(est(180)).toBe(28.81);
  });
});
