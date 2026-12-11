// Beat grid of the score, so the edit can cut on the beat. Pure: takes mono samples and
// returns the tempo and the time of the first beat, or null when the pulse is too weak to
// trust (a rubato passage, a near-silent track). Onset strength (rise in log energy per
// ~23 ms frame) is autocorrelated over 55..180 BPM; the phase is the offset whose beats
// line up with the most onset energy.

export type BeatGrid = { period: number; offset: number; bpm: number; confidence: number };

const HOP = 512;

export function onsetEnvelope(samples: Float32Array, rate: number) {
  const frames = Math.floor(samples.length / HOP);
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) e += samples[i]! * samples[i]!;
    energy[f] = Math.log1p(1000 * (e / HOP));
  }
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) onset[f] = Math.max(0, energy[f]! - energy[f - 1]!);
  // Remove the slow trend so loud passages don't dominate.
  const mean = onset.reduce((a, b) => a + b, 0) / Math.max(1, frames);
  for (let f = 0; f < frames; f++) onset[f] = Math.max(0, onset[f]! - mean);
  return { onset, fps: rate / HOP };
}

export function beatGrid(samples: Float32Array, rate: number): BeatGrid | null {
  const { onset, fps } = onsetEnvelope(samples, rate);
  const n = onset.length;
  if (n < fps * 10) return null;
  const ac = (lag: number) => {
    let s = 0;
    for (let i = lag; i < n; i++) s += onset[i]! * onset[i - lag]!;
    return s / (n - lag);
  };
  // Zero-mean, so the autocorrelation is a correlation: noise scores near 0, a pulse near 1.
  const mean = onset.reduce((a, b) => a + b, 0) / n;
  for (let i = 0; i < n; i++) onset[i] = onset[i]! - mean;
  const zero = ac(0);
  if (zero <= 0) return null;
  let best = { lag: 0, score: -Infinity, raw: 0 };
  const minLag = Math.floor((60 / 180) * fps);
  const maxLag = Math.ceil((60 / 55) * fps);
  for (let lag = minLag; lag <= maxLag; lag++) {
    const raw = ac(lag);
    // Mild preference for tempos near 120 BPM (what the score is asked for).
    const bpm = (60 * fps) / lag;
    const score = raw * Math.exp(-0.5 * Math.log2(bpm / 120) ** 2);
    if (score > best.score) best = { lag, score, raw };
  }
  const confidence = best.raw / zero;
  if (confidence < 0.2) return null;
  // Refine period and phase together: a small error in the period adds up over a long
  // track, so search fractional lags around the best one, each with every phase, for the
  // grid that collects the most onset energy over the whole score.
  const comb = (lag: number, p: number) => {
    let sum = 0;
    for (let t = p; t < n; t += lag) sum += Math.max(0, onset[Math.round(t)] ?? 0);
    return sum;
  };
  let fit = { lag: best.lag, at: 0, sum: -1 };
  for (let lag = best.lag - 1; lag <= best.lag + 1; lag += 0.02) {
    for (let p = 0; p < lag; p += 0.25) {
      const sum = comb(lag, p);
      if (sum > fit.sum) fit = { lag, at: p, sum };
    }
  }
  const lag = fit.lag;
  const phase = { at: fit.at };
  let period = lag / fps;
  // A slow pulse (a half-time ballad) is cut on its eighth notes, so no cut moves by more
  // than a quarter second.
  if (60 / period < 80) period /= 2;
  const offset = (phase.at / fps) % period;
  return { period, offset, bpm: 60 / period, confidence };
}

/**
 * The beat nearest `want` that is at least `min`, at most one beat past `max` (a held
 * last frame), and never before `min`. Without a grid, `want` itself.
 */
export function snap(grid: BeatGrid | null, want: number, min: number, max: number): number {
  if (!grid) return want;
  const k = Math.round((want - grid.offset) / grid.period);
  const candidates = [k - 1, k, k + 1, k + 2].map((i) => grid.offset + i * grid.period);
  const ok = candidates.filter((t) => t >= min && t <= max + grid.period);
  if (!ok.length) return Math.max(want, min);
  return ok.reduce((x, y) => (Math.abs(y - want) < Math.abs(x - want) ? y : x));
}
