import { describe, expect, it, vi, afterEach } from "vitest";
import {
  frequency,
  type PitchObservation,
  type PracticeSession,
} from "../core/music";
import {
  makeMelody,
  segmentNotes,
  recallScore,
  rhythmScore,
  attackMeasurement,
} from "./analysis";
import {
  createSession,
  advance,
  recommend,
  readAttempts,
  readSessions,
  saveSession,
  type Attempt,
} from "./session";
function tone(midi: number, start: number, end: number): PitchObservation[] {
  const frames: PitchObservation[] = [];
  for (let t = start; t < end; t += 25)
    frames.push({ time: t, hz: frequency(midi, 432), clarity: 0.99 });
  return frames;
}
const sung = (values: number[]) =>
  values.map((midi, i) => ({ midi, start: i * 500, end: i * 500 + 400 }));
describe("musical targets", () => {
  it.each([1, 2, 3, 4, 5])("keeps level %i in range", (level) => {
    for (let width = 0; width <= 16; width++)
      for (let variant = 0; variant < 12; variant++) {
        const phrase = makeMelody(level, 49, 49 + width, 432, variant);
        expect(
          phrase.every(
            (p) =>
              p.pitch &&
              p.pitch.midi >= 49 &&
              p.pitch.midi <= 49 + width &&
              p.duration > 0,
          ),
        ).toBe(true);
        expect(phrase.length).toBeGreaterThanOrEqual(
          level === 1 ? 2 : level === 2 ? 3 : 4,
        );
      }
  });
  it("varies rhythm and preserves intentional rests", () => {
    const phrase = makeMelody(5, 48, 72, 440, 0);
    expect(new Set(phrase.map((p) => p.duration)).size).toBeGreaterThan(1);
    expect(phrase[3].startTime).toBeGreaterThan(
      phrase[2].startTime + phrase[2].duration,
    );
  });
});
describe("melodic recall", () => {
  it("separates audible repeated notes and leaves an unbroken note together", () => {
    const frames = [
      ...tone(55, 0, 300),
      ...tone(55, 490, 810),
      ...tone(57, 810, 1100),
    ];
    expect(
      segmentNotes(frames, 432, 0.93).map((n) => Math.round(n.midi)),
    ).toEqual([55, 55, 57]);
    expect(segmentNotes(tone(55, 0, 600), 432, 0.93)).toHaveLength(1);
  });
  it("rejects brief slides, silence, and low-confidence frames", () => {
    const frames = [
      ...tone(50, 0, 250),
      ...tone(51, 250, 300),
      ...tone(52, 300, 600),
    ];
    expect(
      segmentNotes(frames, 432, 0.93).map((n) => Math.round(n.midi)),
    ).toEqual([50, 52]);
    expect(
      segmentNotes(
        frames.map((f) => ({ ...f, clarity: 0.5 })),
        432,
        0.93,
      ),
    ).toEqual([]);
    expect(recallScore([55, 57], [], 25)).toBeNull();
  });
  it("aligns through an extra note or a missing note, independently of tempo", () => {
    expect(recallScore([55, 57, 59], sung([55, 62, 57, 59]), 25)).toMatchObject(
      { absolute: 75, extra: 1 },
    );
    expect(recallScore([55, 57, 59], sung([55, 59]), 25)).toMatchObject({
      absolute: 67,
      missed: 1,
    });
  });
  it("separates transposed intervals from absolute recall", () => {
    expect(recallScore([55, 57, 59], sung([60, 62, 64]), 25)).toMatchObject({
      relative: 100,
      absolute: 0,
    });
    expect(recallScore([55, 55], sung([55]), 25)?.relative).toBeNull();
  });
  it("measures onset timing independently of pitch", () => {
    const steps = makeMelody(1, 55, 60, 432, 0);
    expect(
      rhythmScore(
        steps,
        [
          { midi: 81, start: 500, end: 850 },
          { midi: 79, start: 1150, end: 1500 },
        ],
        500,
      ),
    ).toBe(100);
    expect(
      rhythmScore(
        steps,
        [
          { midi: 55, start: 900, end: 950 },
          { midi: 57, start: 1550, end: 1790 },
        ],
        500,
      ),
    ).toBe(0);
  });
});
describe("note attack", () => {
  it("anchors time to reliable voice and captures a correction", () => {
    const frames = [
      ...tone(62, 0, 40),
      ...tone(54, 400, 600),
      ...tone(55, 600, 1125),
    ];
    expect(attackMeasurement(frames, 55, 432, 25, 0.93)).toMatchObject({
      initial: -100,
      settled: 0,
      corrected: true,
      enterMs: 200,
      stableMs: 400,
    });
  });
  it("requires enough evidence and never bridges a long gap to claim correction", () => {
    expect(attackMeasurement(tone(55, 0, 50), 55, 432, 25, 0.93)).toBeNull();
    expect(
      attackMeasurement(
        [...tone(54, 0, 100), ...tone(55, 500, 900)],
        55,
        432,
        25,
        0.93,
      ),
    ).toMatchObject({ initial: -100, stableMs: null, settled: null });
  });
});
describe("session progression", () => {
  it("budgets each length and keeps skipped blocks in a finished plan", () => {
    for (const m of [10, 20, 30]) {
      let s = createSession("Balanced development", m);
      expect(s.blocks.reduce((n, b) => n + b.budget, 0)).toBeCloseTo(m * 60);
      while (!s.finished) s = advance(s, true);
      expect(s.blocks.every((b) => b.state === "skipped")).toBe(true);
      expect(advance(s, false)).toBe(s);
    }
  });
  it("requires repeated observations and gives effort precedence", () => {
    const row = {
      mode: "Ear training",
      date: 200,
      first: { cents: -80 },
    } as PracticeSession;
    const enough = Array<PracticeSession>(5).fill(row);
    expect(recommend([row], [], [], 250).focus).toBe("Balanced development");
    expect(recommend(enough, [], [], 250).focus).toBe(
      "Ear-to-voice coordination",
    );
    const session = {
      ...createSession("Balanced development", 10),
      date: 200,
      effort: "High",
      finished: true,
    };
    expect(recommend(enough, [session], [], 250).easy).toBe(true);
  });
  it("offers a wider melody only after distinct comfortable sessions", () => {
    const sessions = Array.from({ length: 3 }, () => ({
      ...createSession("Quiet practice", 10),
      date: 200,
      comfort: "Comfortable",
      effort: "Low",
      finished: true,
    }));
    const attempts = sessions.map(
      (s) =>
        ({
          sessionId: s.id,
          date: 200,
          skill: "melody",
          level: 1,
          guided: false,
          mode: "recall",
          recall: { absolute: 100 },
        }) as Attempt,
    );
    expect(recommend([], sessions, attempts, 250).offerLevel).toBe(true);
    expect(
      recommend([], sessions, [attempts[0], attempts[0], attempts[0]], 250)
        .offerLevel,
    ).toBe(false);
  });
});
afterEach(() => vi.unstubAllGlobals());
it("opens existing installations without rewriting history and ignores damaged or future records", () => {
  const storage: Record<string, unknown> = {
    "pitchroom.history": "[1]",
    "pitchroom.training.v1.session.bad": "{",
    "pitchroom.training.v1.attempt.later": '{"v":2}',
  };
  Object.defineProperties(storage, {
    getItem: { value: (key: string) => storage[key] },
    setItem: {
      value: (k: string, v: string) => {
        storage[k] = v;
      },
    },
  });
  vi.stubGlobal("localStorage", storage);
  expect(readSessions()).toEqual([]);
  expect(readAttempts()).toEqual([]);
  const session = advance(createSession("Vocal stability", 20), false);
  expect(saveSession(session)).toBe(true);
  expect(readSessions()).toEqual([session]);
  expect(storage["pitchroom.history"]).toBe("[1]");
});
