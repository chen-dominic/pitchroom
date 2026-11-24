import { describe, it, expect } from "vitest";
import {
  midi,
  validateSong,
  timeline,
  transposeOptions,
  bundled,
  songPrompt,
} from "./song";
import { SongScorer } from "./scoring";
import { frequency } from "../core/music";
const sample = {
  version: 1,
  title: "Test",
  section: "Opening",
  events: [
    { note: "G3", seconds: 0.5, syllable: "da" },
    { note: "G3", seconds: 0.5, syllable: "da" },
    { note: "rest", seconds: 0.5 },
    { note: "A3", seconds: 1 },
  ],
};
describe("song library", () => {
  it("validates the prompt example and starter catalog", () => {
    expect(bundled.length).toBeGreaterThan(1);
    expect(
      validateSong(JSON.parse(songPrompt.split("\n").at(-1)!)).events,
    ).toHaveLength(4);
  });
  it("preserves repeated attacks, durations and rests through transposition", () => {
    const s = timeline(validateSong(sample), 3, 432, true);
    expect(s.map((n) => n.startTime)).toEqual([0, 0.5, 1, 1.5]);
    expect(s.map((n) => n.pitch?.name ?? "rest")).toEqual([
      "B♭3",
      "B♭3",
      "rest",
      "C4",
    ]);
    expect(s[0].duration).toBe(0.5);
    expect(s[0].pitch?.frequency).toBeCloseTo(frequency(58, 432));
    expect(midi("Bb3")).toBe(58);
  });
  it.each([
    [],
    [{ note: "rest", seconds: 1 }],
    [{ note: "Q4", seconds: 1 }],
    [{ note: "G3", seconds: 0 }],
    [{ note: "G3", seconds: "1" }],
    Array(7).fill({ note: "G3", seconds: 20 }),
  ])("rejects invalid or unsingable input", (...items) => {
    expect(() => validateSong({ ...sample, events: items })).toThrow();
  });
  it("prefers zero when a phrase already fits and suggests a complete fit when possible", () => {
    const song = validateSong(sample);
    expect(transposeOptions(song, 48, 59).best).toBe(0);
    expect(transposeOptions(song, 60, 64)).toMatchObject({
      best: 5,
      fullFit: true,
    });
  });
  it("respects duration when a wide phrase cannot fit", () => {
    const song = validateSong({
      ...sample,
      events: [
        { note: "C3", seconds: 0.1 },
        { note: "C5", seconds: 8 },
      ],
    });
    const fit = transposeOptions(song, 48, 59);
    expect(fit.fullFit).toBe(false);
    expect(fit.best).toBeLessThan(-10);
  });
});
describe("timed pitch scoring", () => {
  const steps = timeline(validateSong(sample), 0);
  const observe = (hz: (t: number) => number | null, clarity = 1) => {
    const scorer = new SongScorer(steps, 1000, 440, 25, 0.93);
    for (let t = 0; t < 2500; t += 25)
      scorer.observe({ time: t + 1000, hz: hz(t), clarity });
    return scorer.finish();
  };
  it("excludes rests and follows pitch changes on the timeline", () =>
    expect(observe((t) => frequency(t < 1500 ? 55 : 57))).toMatchObject({
      score: 100,
      coverage: 100,
      notes: [{ score: 100 }, { score: 100 }, { score: 100 }],
    }));
  it("counts a missing last note against the duration-weighted score", () =>
    expect(observe((t) => (t < 1000 ? frequency(55) : null))).toMatchObject({
      score: 50,
      coverage: 50,
    }));
  it("distinguishes off-pitch singing from an empty take", () => {
    expect(observe(() => frequency(50))).toMatchObject({
      score: 0,
      coverage: 100,
    });
    expect(observe(() => null)).toBeNull();
    expect(observe(() => frequency(55), 0.3)).toBeNull();
  });
  it("limits credit across gaps and ignores count-in samples", () => {
    const scorer = new SongScorer(steps, 1000, 440, 25, 0.93);
    scorer.observe({ time: 500, hz: 196, clarity: 1 });
    scorer.observe({ time: 1010, hz: 196, clarity: 1 });
    expect(scorer.finish()?.score).toBe(4);
  });
});
