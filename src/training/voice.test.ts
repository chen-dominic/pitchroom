import { describe, it, expect } from "vitest";
import { RangeHold, countNumber, glideStep, rangeSummary } from "./voice";
import { alignReference } from "../audio/recordings";
describe("vocal exploration", () => {
  it("shows each count for a second", () =>
    expect([3.03, 2.99, 2, 1.01, 1, 0.01].map(countNumber)).toEqual([
      3, 3, 2, 2, 1, 1,
    ]));
  it("requires a continuous confident note", () => {
    const hold = new RangeHold(440, 0.93);
    const observe = (time: number, clarity = 0.99) =>
      hold.observe({ time, hz: 440, clarity });
    for (let t = 0; t <= 500; t += 50) expect(observe(t)).toBeNull();
    expect(observe(550, 0.1)).toBeNull();
    for (let t = 600; t < 1350; t += 50) expect(observe(t)).toBeNull();
    expect(observe(1350)).toBeCloseTo(69);
  });
  it("keeps unconfirmed extremes separate from comfortable notes", () => {
    expect(
      rangeSummary([
        { midi: 50, comfortable: true },
        { midi: 55, comfortable: true },
        { midi: 60, comfortable: false },
      ]),
    ).toEqual({ heard: [50, 60], comfortable: [50, 55] });
    expect(rangeSummary([])).toEqual({ heard: null, comfortable: null });
  });
  it.each([0, 1, 2])(
    "scales glide %s to the selected range and hold length",
    (i) => {
      const step = glideStep(i, 48, 51, 432, 6);
      expect(step.duration).toBe(6);
      expect(step.contour!.every((p) => p.midi >= 48 && p.midi <= 51)).toBe(
        true,
      );
      expect(step.contour![0].at).toBe(0);
      expect(step.contour!.at(-1)!.at).toBe(1);
    },
  );
  it("retains the correct part of a glide for a shortened take", () => {
    const [step] = alignReference([glideStep(2, 48, 54, 432, 6)], 1.5, 1.5);
    expect(step.contour).toEqual([
      { at: 0, midi: 51 },
      { at: 1, midi: 54 },
    ]);
    expect(step.duration).toBe(1.5);
  });
});
