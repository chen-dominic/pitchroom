import { expect, it } from "vitest";
import { RangeTimer } from "./rangeSearch";
it("banks correct time across wrong pitches, silence, playback and missing frames", () => {
  const timer = new RangeTimer();
  for (let t = 0; t <= 800; t += 50) timer.observe(t, true);
  timer.observe(850, false);
  timer.observe(3000, false);
  timer.observe(5000, true);
  expect(timer.earnedMs).toBe(800);
  timer.observe(6100, true);
  expect(timer.earnedMs).toBe(800);
  for (let t = 6150; t <= 7350; t += 50) timer.observe(t, true);
  expect(timer.earnedMs).toBe(2000);
});
