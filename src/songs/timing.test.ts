import { describe, it, expect } from "vitest";
import { frequency, note } from "../core/music";
import { SongScorer, RESPONSE_TAIL_SECONDS } from "./scoring";
import type { Step } from "./song";

const steps: Step[] = [60, 62, 64, 65, 67, 65, 64, 62, 60].map((m, i) => ({
  pitch: note(m),
  startTime: i * 0.6,
  duration: 0.6,
}));
function run(delay: number, speed = 1, wrong = false, tail = true) {
  const scorer = new SongScorer(steps, 1000, 440, 25, 0.93);
  for (let t = 0; t <= 5.4 + (tail ? RESPONSE_TAIL_SECONDS : 0); t += 0.01) {
    const at = (t - delay) / speed,
      index = Math.floor((at + 1e-8) / 0.6);
    const midi =
      at >= 0 && index < steps.length
        ? steps[index].pitch!.midi + (wrong ? 1 : 0)
        : null;
    scorer.observe({
      time: 1000 + t * 1000,
      hz: midi === null ? null : frequency(midi),
      clarity: 1,
    });
  }
  return scorer.finish()!;
}
describe("consistent response delay", () => {
  it("forgives one small delay without changing the melody or stretching time", () => {
    const strict = run(0),
      late = run(0.18);
    expect(strict.score).toBeGreaterThanOrEqual(99);
    expect(strict.responseDelayMs).toBe(0);
    expect(late.score).toBeGreaterThanOrEqual(99);
    expect(late.responseDelayMs).toBeGreaterThanOrEqual(170);
    expect(late.responseDelayMs).toBeLessThanOrEqual(190);
    expect(late.rawScore).toBeLessThan(75);
  });
  it("keeps pitch mistakes, tempo drift and excessive delay meaningful", () => {
    expect(run(0.18, 1, true).score).toBeLessThan(10);
    expect(run(0.1, 1.15).score).toBeLessThan(75);
    expect(run(0.65).score).toBeLessThan(60);
    expect(run(0.65).responseDelayMs).toBeLessThanOrEqual(250);
  });
  it("captures the delayed last note and requires evidence from distinct target pitches", () => {
    expect(run(0.25).score).toBeGreaterThanOrEqual(99);
    const scorer = new SongScorer(
      [{ pitch: note(60), startTime: 0, duration: 1 }],
      0,
      440,
      25,
      0.93,
    );
    for (let t = 0; t <= 1250; t += 10)
      scorer.observe({
        time: t,
        hz: t >= 200 ? frequency(60) : null,
        clarity: 1,
      });
    expect(scorer.finish()).toMatchObject({
      responseDelayMs: 0,
      score: 80,
      rawScore: 80,
    });
  });
  it("keeps silent or low-confidence takes unscored", () => {
    for (const hz of [null, frequency(60)]) {
      const scorer = new SongScorer(steps, 0, 440, 25, 0.93);
      for (let t = 0; t < 5700; t += 25)
        scorer.observe({ time: t, hz, clarity: 0.2 });
      expect(scorer.finish()).toBeNull();
    }
  });
  it("ignores count-in frames and repeated/out-of-order observations", () => {
    const scorer = new SongScorer(steps, 1000, 440, 25, 0.93);
    scorer.observe({ time: 0, hz: frequency(60), clarity: 1 });
    for (let t = 0; t < 5400; t += 10) {
      const o = {
        time: 1000 + t,
        hz: frequency(steps[Math.floor(t / 600)].pitch!.midi),
        clarity: 1,
      };
      scorer.observe(o);
      scorer.observe(o);
    }
    const result = scorer.finish();
    expect(result).toMatchObject({
      score: 100,
      responseDelayMs: 0,
      rawScore: 100,
    });
    expect(scorer.finish()).toEqual(result);
  });
});
