import { describe, it, expect } from "vitest";
import { defaults } from "./store";
import { frequency } from "./music";
import { HoldCapture } from "./holds";
import { coachingReport } from "./report";
function takeWith(cents: (ms: number) => number) {
  const capture = new HoldCapture(55, defaults);
  let last;
  for (let ms = 0; ms <= 3000; ms += 30)
    last = capture.push({
      time: ms,
      hz: frequency(55 + cents(ms) / 100),
      clarity: 0.99,
    });
  if (!last) throw Error("Expected three-second take");
  return last;
}
describe("sustained notes", () => {
  it("separates a steady flat note from a drifting one", () => {
    const flat = takeWith(() => -32);
    expect(flat.onset).toBeCloseTo(-32);
    expect(flat.drift).toBeCloseTo(0);
    expect(flat.spread).toBeCloseTo(0);
    expect(flat.inTune).toBe(0);
    const drifting = takeWith((ms) => ms / 50);
    expect(drifting.drift).toBeGreaterThan(50);
    expect(drifting.spread).toBeCloseTo(48);
    expect(drifting.inTune).toBeGreaterThan(40);
    expect(drifting.inTune).toBeLessThan(45);
  });
  it("restarts on silence, low confidence or missing observations", () => {
    const c = new HoldCapture(55, defaults);
    for (let time = 0; time < 2850; time += 30)
      expect(c.push({ time, hz: 196, clarity: 1 })).toBeNull();
    c.push({ time: 2850, hz: null, clarity: 0 });
    expect(c.duration).toBe(0);
    c.push({ time: 2900, hz: 196, clarity: 1 });
    c.push({ time: 2930, hz: 196, clarity: 0.4 });
    expect(c.duration).toBe(0);
    c.push({ time: 2960, hz: 196, clarity: 1 });
    expect(c.push({ time: 6160, hz: 196, clarity: 1 })).toBeNull();
    expect(c.duration).toBe(0);
  });
  it("exports legacy rounds, corrections and holds without a device identifier", () => {
    const report = coachingReport(
      [
        {
          id: "old",
          group: "session",
          date: Date.now() - 1000,
          mode: "Ear training",
          target: 55,
          first: { midi: 56, cents: 100, correct: false },
          corrected: { midi: 55, cents: 0, correct: true },
        },
      ],
      [takeWith(() => 0)],
      { ...defaults, device: "private-device-id" },
    );
    expect(report).toContain("unrecorded");
    expect(report).toContain(
      "Last 7 days | Ear training | 1 | 0 | 100.0 | 1 / 1",
    );
    expect(report).toContain("Sustained notes (1)");
    expect(report).not.toContain("private-device-id");
  });
});
