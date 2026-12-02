import { afterEach, describe, expect, it, vi } from "vitest";
import { frequency, type PitchObservation } from "../core/music";
import { defaults } from "../core/store";
import { readRange } from "../training/voice";
import { measure, rules } from "./measure";
import {
  advance,
  blankAnnotation,
  modes,
  planNotes,
  readAssessments,
  saveAssessment,
  type Session,
} from "./session";
import {
  buildReport,
  compare,
  entries,
  jsonReport,
  markdown,
  periods,
  selectSessions,
  summary,
} from "./report";
const cfg = { tuning: 440, tolerance: 25, confidence: 0.93, durationMs: 2500 };
function frames(count: number, fn: (i: number) => number | null) {
  return Array.from({ length: count }, (_, i): PitchObservation => {
    const m = fn(i),
      hz = m === null ? null : frequency(m);
    return {
      time: i * 25,
      hz,
      rawHz: hz,
      clarity: hz === null ? 0 : 1,
      rms: hz === null ? 0 : 0.01,
    };
  });
}
const full = () => frames(101, () => 60);
function session(date = 1000): Session {
  const result = measure(full(), 0, 60, cfg).result;
  return {
    v: 1,
    id: String(date),
    date,
    mode: modes[1],
    plan: planNotes(58, 60, 62, false, modes[1]),
    cursor: 0,
    status: "open",
    skips: [],
    config: cfg,
    conditions: {
      vowel: "Oo",
      volume: "Quiet",
      other: "",
      output: "Headphones",
      distanceCm: 20,
    },
    journal: "Felt easier on the second try.",
    detector: { ...rules },
    saveAudio: false,
    saveTrace: false,
    glide: false,
    attempts: [
      {
        id: "a" + date,
        date,
        index: 0,
        direction: "Starting note",
        result,
        annotation: { ...blankAnnotation(), effort: 2 },
        config: cfg,
        input: {
          deviceAlias: "Input A",
          sampleRateHz: 48000,
          noiseSuppression: false,
          echoCancellation: false,
          autoGainControl: false,
        },
        recordingId: null,
        hasTrace: false,
      },
    ],
  };
}
function mockStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
  });
  return map;
}
afterEach(() => vi.unstubAllGlobals());
describe("assessment response windows", () => {
  it("separates a silent window from no observed frames", () => {
    const silence = measure(
        frames(101, () => null),
        0,
        60,
        cfg,
      ).result,
      missing = measure([], 0, 60, cfg).result;
    expect(silence.metrics).toMatchObject({
      medianHz: null,
      initialCents: null,
      coveragePct: 0,
      withinVoicedPct: null,
      unreliableFrames: 101,
      longestStableMs: null,
    });
    expect(missing.metrics.coveragePct).toBeNull();
    expect(silence.quality).toBe("insufficient");
    expect(missing.rawLow).toBeNull();
  });
  it("reports distinct voiced-time and full-window denominators", () => {
    const { result } = measure(
      frames(101, (i) => (i < 50 ? 60 : null)),
      0,
      60,
      cfg,
    );
    expect(result.quality).toBe("matched");
    expect(result.metrics).toMatchObject({
      medianMidi: 60,
      signedCents: 0,
      voicedMs: 1225,
      longestStableMs: 1225,
      withinVoicedPct: 100,
      withinWindowPct: 49,
      coveragePct: 49,
      enterMs: 0,
      stableMs: 200,
    });
  });
  it("retains a transient raw octave for inspection and excludes it from sustained notes", () => {
    const obs = full();
    obs[20] = { ...obs[20], hz: null, rawHz: frequency(72), clarity: 0.3 };
    const r = measure(obs, 0, 60, cfg);
    expect(r.result.rawHigh?.flags).toContain("possible octave substitution");
    expect(r.result.rawHigh?.flags).toContain("low confidence");
    expect(r.result.sustained).toEqual([60]);
    expect(r.trace[20]).toMatchObject({
      rawMidi: 72,
      midi: null,
      reliable: false,
    });
    expect(r.result.metrics.interruptions).toBe(1);
  });
  it("flags a two-octave jump even when the detector stays there", () => {
    const measured = measure(
      frames(101, (i) => (i < 50 ? 60 : 84)),
      0,
      60,
      cfg,
    ).result;
    expect(measured.sustained).toEqual([60]);
    expect(measured.metrics.jumps).toBe(1);
    expect(measured.rawHigh?.flags).toEqual(
      expect.arrayContaining([
        "possible octave substitution",
        "pitch jump before this segment",
      ]),
    );
  });
  it("does not validate a persistent octave substitution or credit a brief run", () => {
    const octave = measure(
      frames(101, () => 72),
      0,
      60,
      cfg,
    ).result;
    expect(octave.quality).toBe("limited");
    expect(octave.sustained).toEqual([]);
    expect(
      measure(
        frames(3, () => 60),
        0,
        60,
        cfg,
      ).result.metrics.reliableFrames,
    ).toBe(0);
    expect(
      measure(
        frames(15, () => 60),
        0,
        60,
        cfg,
      ).result.sustained,
    ).toEqual([]);
    expect(
      measure(
        full().map((f) => ({ ...f, clarity: 0.2 })),
        0,
        60,
        cfg,
      ).result.metrics.medianHz,
    ).toBeNull();
  });
  it("tracks attack, signed drift and settled pitch relative to reliable detection", () => {
    const r = measure(
      frames(101, (i) => (i < 10 ? null : i <= 22 ? 59.6 : 60)),
      0,
      60,
      cfg,
    ).result;
    expect(r.metrics.initialCents).toBe(-40);
    expect(r.metrics.settledCents).toBe(0);
    expect(r.metrics.enterMs).toBe(325);
    expect(r.metrics.driftCents).toBeCloseTo(40);
    expect(r.metrics.spreadCents).toBeCloseTo(40);
  });
  it("discards reference and out-of-window evidence, and never bridges a large gap", () => {
    const obs = frames(161, (i) => (i < 40 ? 72 : 60)).filter(
      (f) => f.time < 1600 || f.time > 2200,
    );
    const r = measure(obs, 1000, 60, cfg).result;
    expect(r.rawHigh?.midi).toBe(60);
    expect(r.metrics.interruptions).toBe(1);
    expect(r.metrics.driftCents).toBeNull();
    expect(r.metrics.longestStableMs).toBe(1275);
  });
});
describe("assessment protocols and coaching evidence", () => {
  it("plans both directions and bounds the short check-in", () => {
    expect(planNotes(54, 60, 63, true, modes[2]).map((x) => x.midi)).toEqual([
      60, 61, 59,
    ]);
    expect(planNotes(58, 60, 61, false, modes[0]).map((x) => x.midi)).toEqual([
      60, 59, 58, 61,
    ]);
  });
  it("finishes a direction, preserves skips, and saves partial work", () => {
    const s = session();
    const down = advance(s, "continue");
    expect(down.cursor).toBe(1);
    const up = advance(down, "turn");
    expect(up.cursor).toBe(3);
    expect(up.skips).toEqual([1, 2]);
    expect(advance(up, "finish").status).toBe("partial");
    const last = advance(advance(up, "skip"), "skip");
    expect(last.status).toBe("partial");
    expect(last.attempts).toHaveLength(1);
  });
  it("counts comparable repeats and keeps effort separate from raw extremes", () => {
    const a = session(),
      b = session(2000);
    let stats = summary(entries([a, b]));
    expect(stats.repeatable).toEqual([60]);
    expect(stats.comfortable).toEqual([60]);
    b.conditions.volume = "Normal comfortable";
    b.attempts[0].annotation.effort = 5;
    stats = summary(entries([a, b]));
    expect(stats.repeatable).toEqual([]);
    expect(stats.discomfort).toEqual([60]);
    expect(compare(a, b).changes).toEqual([]);
    b.conditions.volume = a.conditions.volume;
    expect(compare(a, b).changes[0].effortDelta).toBe(3);
  });
  it("preserves the earlier range data and resumes a stored assessment amid corrupt or unknown entries", () => {
    const m = mockStorage(),
      old = { v: 1, date: 500, readings: [{ midi: 59, comfortable: true }] };
    m.set("pitchroom.range.v1", JSON.stringify(old));
    m.set("pitchroom.assessment.v1.broken", "{");
    m.set("pitchroom.assessment.v1.future", JSON.stringify({ v: 2 }));
    const s = advance(session(), "continue");
    expect(saveAssessment(s)).toBe(true);
    expect(readAssessments()).toEqual([s]);
    expect(readRange()).toEqual(old);
  });
  it("filters by date and selection, includes the nearest comparable baseline and exports nulls without private IDs", async () => {
    const day = 86400000,
      a = session(day),
      b = session(12 * day),
      c = session(14 * day);
    b.conditions.vowel = "Ee";
    expect(selectSessions([a, b, c], periods[1], [], 15 * day)).toEqual([c, b]);
    expect(selectSessions([c, b, a], periods[3], [a.id])).toEqual([a]);
    const r = buildReport([c], [a, b, c], "Coach context", null);
    expect(r.comparisons[0].before).toBe(a.id);
    expect(markdown(r, true)).toContain("Per-take measurements");
    expect(markdown(r, false)).toContain("Coach context");
    expect(markdown(r, false)).toContain(c.journal);
    const exported = await jsonReport(
      r,
      { ...defaults, device: "private-device" },
      true,
    );
    expect(exported.schemaVersion).toBe("pitchroom.vocal-assessment/1");
    expect(exported.sessions[0].attempts[0].trace).toBeNull();
    expect(JSON.stringify(exported)).not.toContain("private-device");
    expect(exported.sessions[0].attempts[0].registerMarkers).toBeNull();
  });
});

describe("guided range discovery", () => {
  it("grows from the actual starting note and turns on reported difficulty", () => {
    const s = session();
    s.guidedRange = true;
    s.plan = s.plan.slice(0, 1);
    const down = advance(s, "continue");
    expect(down.plan.map((p) => p.midi)).toEqual([60, 59]);
    down.attempts.push({
      ...s.attempts[0],
      index: 1,
      annotation: { ...blankAnnotation(), effort: 4 },
    });
    const up = advance(down, "continue");
    expect(up.plan[2]).toEqual({ midi: 61, direction: "Ascending" });
    expect(advance(up, "continue").status).toBe("complete");
    expect(advance(s, "finish").plan).toHaveLength(1);
  });
  it("stays within supported notes and accepts an early finish without evidence", () => {
    const s = session();
    s.guidedRange = true;
    s.plan = [{ midi: 36, direction: "Starting note" }];
    expect(advance(s, "continue").plan[1]).toEqual({
      midi: 37,
      direction: "Ascending",
    });
    s.plan = [
      { midi: 84, direction: "Starting note" },
      { midi: 83, direction: "Descending" },
    ];
    s.cursor = 1;
    expect(advance(s, "turn").status).toBe("complete");
    s.attempts = [];
    expect(advance(s, "finish").status).toBe("partial");
  });
});

describe("quick range test", () => {
  it("brackets both easy limits, tests midpoints, and never repeats a target", () => {
    let s = session();
    s.guidedRange = true;
    s.mode = modes[3];
    s.plan = s.plan.slice(0, 1);
    s.attempts = [];
    const template = session().attempts[0];
    while (s.status === "open") {
      const { midi, direction } = s.plan[s.cursor];
      const easy = midi >= 54 && midi <= 63;
      s.attempts.push({
        ...template,
        index: s.cursor,
        direction,
        earnedMs: easy ? 2000 : 0,
        annotation: { ...blankAnnotation(), effort: easy ? 2 : 4 },
      });
      s = advance(s, "continue");
      expect(s.plan.length).toBeLessThan(20);
    }
    expect(s.plan.map((p) => p.midi)).toEqual([60, 56, 52, 54, 53, 64, 62, 63]);
  });
});
