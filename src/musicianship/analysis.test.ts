import { it, expect } from "vitest";
import { arrangements, distribution } from "./arrangements";
import { type Song, transposeOptions } from "../songs/song";
import { note } from "../core/music";
import { chord } from "../theory/music";
import { question, vocalAnswer } from "./drills";
import { recallScore, segmentNotes } from "../training/analysis";
import { validActivity, skillGroups, type Activity } from "./activity";
const song = (events: [number, number][]): Song => ({
  version: 1,
  title: "Study",
  section: "A",
  events: events.map(([m, seconds]) => ({ note: note(m).name, seconds })),
});
const rank = (s: Song) => arrangements(s, 48, 55, null, [], 0, "High G");
it("uses duration weighting with the legacy fallback and no assumed comfort", () => {
  const a = song([
      [48, 8],
      [60, 1],
    ]),
    b = song([
      [48, 1],
      [60, 8],
    ]);
  expect(distribution(a).median).toBe(48);
  expect(distribution(b).median).toBe(60);
  expect(rank(a).best?.offset).toBe(transposeOptions(a, 48, 55).best);
  expect(rank(a).best?.offset).not.toBe(rank(b).best?.offset);
  expect(rank(a).fullFit).toBe(false);
  expect(rank(a).original.within).toBe(89);
  expect(rank(a).original.unknown).toEqual([48, 60]);
  expect(rank(a).easy).toBeNull();
});
it("retains conflicts conservatively and excludes discomfort from recommendations", () => {
  const s = song([
    [52, 4],
    [55, 1],
  ]);
  const result = arrangements(
    s,
    48,
    60,
    {
      comfortable: [52, 55],
      discomfort: [55],
      effortful: [52],
      repeatable: [],
      sustained: [],
    },
    [chord("Bb")],
    5,
    "Low G",
  );
  expect(result.original.avoid).toEqual([55]);
  expect(result.original.effortSeconds).toBe(4);
  expect(result.best?.avoid).toEqual([]);
  expect(result.easy?.forms?.capo).toBeLessThanOrEqual(5);
});
it("keeps vocal targets in configured bounds without stretching on success", () => {
  for (let i = 0; i < 60; i++) {
    const q = question("Sing an interval", "Interval names", 48, 53)!;
    expect(q.target).toBeGreaterThanOrEqual(48);
    expect(q.target).toBeLessThanOrEqual(53);
    expect(q.start).toBeGreaterThanOrEqual(48);
    expect(q.start).toBeLessThanOrEqual(53);
  }
  expect(question("Sing an interval", "Direction", 52, 52)).toBeNull();
  expect(question("Hear an interval", "Direction", 52, 52)).toBeTruthy();
  expect(vocalAnswer("Find a chord tone", 52, 64.22)).toEqual({
    correct: true,
    cents: 22,
  });
  expect(vocalAnswer("Sing an interval", 52, 64.22).correct).toBe(false);
});
const targets = [60, 64, 67, 65];
const compare = (ns: number[], t = targets) =>
  recallScore(
    t,
    ns.map((midi, i) => ({ midi, start: i, end: i + 0.5 })),
    25,
  );
it("distinguishes exact, octave-equivalent and globally transposed melodies", () => {
  expect(compare(targets)).toMatchObject({
    absolute: 100,
    relative: 100,
    comparison: { offset: 0, pitchClassPct: 100, octaveSwitches: 0 },
  });
  expect(compare(targets.map((n) => n - 12))?.comparison).toMatchObject({
    offset: -12,
    consistentOctaves: -1,
    pitchClassPct: 100,
  });
  expect(compare([60, 64, 55, 53])?.comparison).toMatchObject({
    offset: null,
    octaveSwitches: 1,
    contourChanges: 1,
    pitchClassPct: 100,
  });
  expect(compare(targets.map((n) => n + 3))?.comparison).toMatchObject({
    offset: 3,
    support: 4,
    relativePitchPct: 100,
  });
});
it("retains missing/extra evidence, residuals and limits offset claims", () => {
  expect(compare([60, 64, 65])?.comparison.missing).toBe(1);
  expect(compare([60, 64, 70, 67, 65])?.comparison.extra).toBe(1);
  expect(compare([60, 64.17, 66, 65])?.comparison.pairs[1].residualCents).toBe(
    17,
  );
  expect(compare([50, 50, 50], [55, 55, 55])?.comparison.offset).toBeNull();
  expect(compare([57, 61], [60, 64])?.comparison.offset).toBeNull();
  expect(compare([])).toBeNull();
  expect(
    segmentNotes([{ hz: 440, clarity: 0.1, time: 10 }], 440, 0.93),
  ).toEqual([]);
});
it("validates new records and separates attempts by assistance", () => {
  const a: Activity = {
    v: 1,
    id: "a",
    round: "1",
    date: 1,
    kind: "Lesson",
    topic: "Intervals",
    detail: "answer",
    assistance: "Guided",
    correct: true,
    tryNumber: 1,
    cents: null,
    heard: null,
    target: null,
    confidence: null,
    sessionId: null,
    clip: null,
  };
  expect(validActivity(a)).toBe(true);
  expect(validActivity({ ...a, v: 2 })).toBe(false);
  expect(validActivity({ ...a, cents: "10" })).toBe(false);
  expect(
    skillGroups([a, { ...a, tryNumber: 2 }, { ...a, assistance: "By ear" }]),
  ).toHaveLength(3);
});
