import { describe, expect, it, vi } from "vitest";
import { PitchDetector } from "pitchy";
import {
  frequency,
  median,
  note,
  pitch,
  randomTarget,
  score,
  StableHold,
} from "./music";
import { PitchFilter } from "../audio/input";
describe("equal temperament", () => {
  it.each([
    [60, "C4"],
    [59, "B3"],
    [48, "C3"],
    [69, "A4"],
    [0, "C-1"],
  ])("names MIDI %i", (n, name) => expect(note(Number(n)).name).toBe(name));
  it("uses the selected reference tuning", () => {
    expect(frequency(69)).toBe(440);
    expect(pitch(frequency(55, 432), 432)).toBeCloseTo(55);
    expect(frequency(60)).toBeCloseTo(261.626, 2);
  });
  it("spells accidentals and rounds across octave boundaries", () => {
    expect(note(61, 440, true).name).toBe("D♭4");
    expect(note(59.51).name).toBe("C4");
  });
  it("scores signed cents, including the tolerance boundary", () => {
    expect(score(59.75, 60, 25)).toEqual({
      midi: 59.75,
      cents: -25,
      correct: true,
    });
    expect(score(60.3, 60, 25).correct).toBe(false);
  });
  it.each([
    { beginner: true, high: 72, expectedHigh: 60 },
    { beginner: false, high: 72, expectedHigh: 72 },
    { beginner: true, high: 55, expectedHigh: 55 },
    { beginner: true, high: 48, expectedHigh: 48 },
  ])(
    "offers every eligible semitone for $beginner beginner, high $high",
    ({ beginner, high, expectedHigh }) => {
      const low = 48;
      const count = expectedHigh - low + 1;
      const random = vi.spyOn(Math, "random");
      try {
        for (let i = 0; i < count; i++) {
          random.mockReturnValue((i + 0.5) / count);
          expect(randomTarget(low, high, beginner)).toBe(low + i);
        }
        random.mockReturnValue(0);
        expect(randomTarget(low, high, beginner, low)).toBe(
          count > 1 ? low + 1 : low,
        );
      } finally {
        random.mockRestore();
      }
    },
  );
  it("takes an even-sample median", () => expect(median([5, 1, 3, 7])).toBe(4));
});
describe("stable attempts", () => {
  it("requires the full continuous hold", () => {
    const h = new StableHold();
    expect(h.push(0, 55, 0.2, 55)).toBeNull();
    expect(h.push(100, 55.1, 0.2, 55)).toBeNull();
    expect(h.push(200, 54.9, 0.2, 55)).toBe(55);
  });
  it.each([null, 57, NaN])(
    "resets on silence or unstable input (%s)",
    (bad) => {
      const h = new StableHold();
      h.push(0, 55, 0.2);
      h.push(100, 55, 0.2);
      h.push(180, bad, 0.2);
      expect(h.push(220, 55, 0.2)).toBeNull();
    },
  );
  it("rejects stale frames and out-of-tolerance holds", () => {
    const h = new StableHold();
    h.push(0, 55, 0.2);
    expect(h.push(250, 55, 0.2)).toBeNull();
    expect(h.push(300, 55.4, 0.2, 55)).toBeNull();
    expect(h.progress).toBe(0);
  });
});
describe("audio estimates", () => {
  it("detects a harmonic-rich G3 at different levels", () => {
    for (const amp of [0.025, 0.4]) {
      const f = frequency(55),
        data = Float32Array.from(
          { length: 4096 },
          (_, i) =>
            amp *
            (Math.sin((i * 2 * Math.PI * f) / 48000) +
              0.7 * Math.sin((i * 4 * Math.PI * f) / 48000)),
        );
      const [hz, clarity] = PitchDetector.forFloat32Array(4096).findPitch(
        data,
        48000,
      );
      expect(Math.abs(pitch(hz) - 55)).toBeLessThan(0.05);
      expect(clarity).toBeGreaterThan(0.93);
    }
  });
  it("rejects noise, silence and transient octave jumps", () => {
    const f = new PitchFilter();
    expect(f.update(220, 0.4, 0.2, 0.93)).toBeNull();
    expect(f.update(220, 1, 0.001, 0.93)).toBeNull();
    f.update(220, 1, 0.2, 0.93);
    expect(f.update(220, 1, 0.2, 0.93)).toBe(220);
    expect(f.update(440, 1, 0.2, 0.93)).toBeNull();
    expect(f.update(220, 1, 0.2, 0.93)).toBe(220);
  });
});
