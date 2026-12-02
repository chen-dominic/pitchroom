import { describe, expect, it } from "vitest";
import {
  previousWarmupScores,
  routines,
  warmupPlan,
  type WarmupSession,
} from "./warmups";
import { SongScorer } from "../songs/scoring";
import { frequency } from "./music";

describe("range-fitted warm-ups", () => {
  it.each(routines)(
    "keeps $name in range even for a single usable note",
    (r) => {
      for (let width = 0; width <= 48; width++) {
        const plan = warmupPlan(r, 36, 36 + width, 84, 432);
        expect(plan.low).toBeGreaterThanOrEqual(36);
        expect(plan.high).toBeLessThanOrEqual(36 + width);
        expect(plan.roundStarts).toHaveLength(3);
        expect(
          plan.steps.every(
            (s) =>
              s.pitch && s.pitch.frequency === frequency(s.pitch.midi, 432),
          ),
        ).toBe(true);
      }
    },
  );
  it("fits the complete pattern, breath, count-in and ascending keys to one clock", () => {
    const p = warmupPlan(routines[0], 48, 72, 120, 440);
    expect(p.seconds).toBe(0.5);
    expect(p.roundStarts).toEqual([4, 12, 20]);
    expect(p.steps.map((s) => s.pitch!.midi - p.low)).toEqual([
      0, 2, 4, 2, 0, 1, 3, 5, 3, 1, 2, 4, 6, 4, 2,
    ]);
    expect(p.steps[0].startTime).toBe(2);
    expect(p.steps[4].duration).toBe(1);
    expect(p.duration).toBe(13);
  });
  it("previews the same first phrase immediately and only once", () => {
    const p = warmupPlan(routines[2], 48, 61, 60, 440, true);
    expect(p.roundStarts).toEqual([0]);
    expect(p.duration).toBe(10);
    expect(p.steps.map((s) => s.pitch!.midi - p.low)).toEqual(
      routines[2].offsets,
    );
  });
});

describe("warm-up accuracy", () => {
  const plan = warmupPlan(routines[0], 48, 72, 120, 432);
  it("scores scheduled notes against their transposed targets, ignoring the count-in and breaths", () => {
    const scorer = new SongScorer(plan.steps, 500, 432, 25, 0.93);
    for (let ms = 0; ms < plan.duration * 1000; ms += 10) {
      const step = plan.steps.find(
        (s) =>
          ms >= s.startTime * 1000 && ms < (s.startTime + s.duration) * 1000,
      );
      const hz = step?.pitch?.frequency ?? 880;
      scorer.observe({
        time: ms + 500,
        hz: step === plan.steps[0] ? hz * 2 : hz,
        clarity: 1,
      });
    }
    const result = scorer.finish()!;
    expect(result.notes.map((n) => n.score)).toEqual(
      plan.steps.map((_, i) => (i === 0 ? 0 : 100)),
    );
    expect(result.coverage).toBe(100);
    expect(result.score).toBe(94);
  });
  it("leaves a routine unscored when pitch is heard only between rounds", () => {
    const scorer = new SongScorer(plan.steps, 0, 432, 25, 0.93);
    scorer.observe({ time: 80, hz: 440, clarity: 1 });
    scorer.observe({ time: 5400, hz: 440, clarity: 1 });
    scorer.observe({ time: 6200, hz: 440, clarity: 0.2 });
    expect(scorer.finish()).toBeNull();
  });
  it("uses the previous matching take, including a real zero score", () => {
    const base = {
      id: "old",
      date: 1,
      name: "Three-note hum",
      rounds: 3,
      bpm: 84,
      low: 48,
      high: 54,
    };
    const a = {
      guide: true,
      metronome: true,
      tuning: 440,
      confidence: 0.93,
      tolerance: 25,
      result: {
        score: 0,
        coverage: 100,
        notes: [{ name: "C3", seconds: 1, score: 0, coverage: 100 }],
      },
    };
    const sessions: WarmupSession[] = [
      {
        ...base,
        id: "new",
        assessment: { ...a, result: { ...a.result, score: 70 } },
      },
      { ...base, id: "quiet", assessment: { ...a, result: null } },
      {
        ...base,
        id: "adjusted",
        assessment: {
          ...a,
          result: {
            ...a.result,
            scoringVersion: "response-offset-v1",
            responseDelayMs: 150,
            rawScore: 40,
          },
        },
      },
      { ...base, id: "solo", assessment: { ...a, guide: false } },
      { ...base, id: "faster", bpm: 110, assessment: a },
      { ...base, id: "easier", assessment: { ...a, tolerance: 50 } },
      { ...base, id: "first", assessment: a },
      base,
    ];
    expect([...previousWarmupScores(sessions)]).toEqual([["new", 0]]);
  });
});
