import { note } from "./music";
import type { NoteScore, TimingAdjustment } from "../songs/scoring";
import type { Step } from "../songs/song";

export const routines = [
  {
    name: "Three-note hum",
    focus: "Small steps",
    cue: "Hum “mm” gently with your lips together. Connect the notes in one breath.",
    offsets: [0, 2, 4, 2, 0],
  },
  {
    name: "Five-note scale",
    focus: "Even movement",
    cue: "Sing “oo” as you walk up the scale and back down. Give each note the same amount of space.",
    offsets: [0, 2, 4, 5, 7, 5, 4, 2, 0],
  },
  {
    name: "Skipping thirds",
    focus: "Interval accuracy",
    cue: "Sing “nah” on each note. Listen for the upward skips and the smaller steps back down.",
    offsets: [0, 4, 2, 5, 4, 7, 5, 2, 0],
  },
  {
    name: "Lip trill",
    focus: "Connected airflow",
    cue: "Let your lips flutter on a gentle “brr” as you follow the notes. A soft hum also works if the flutter breaks.",
    offsets: [0, 4, 7, 4, 0],
  },
];
export type Routine = (typeof routines)[number];

export function warmupPlan(
  routine: Routine,
  low: number,
  high: number,
  bpm: number,
  tuning: number,
  preview = false,
) {
  const width = high - low;
  let offsets = routine.offsets.filter((n) => n <= width);
  offsets = offsets.filter((n, i) => i === 0 || n !== offsets[i - 1]);
  if (offsets.length === 1 && width > 0) offsets = [0, Math.min(2, width), 0];
  const span = Math.max(...offsets);
  const room = width - span;
  const first = low + Math.max(0, Math.floor((room - 2) / 2));
  const rounds = preview ? 1 : 3;
  const seconds = 60 / bpm;
  const countIn = preview ? 0 : 4;
  let beat = countIn;
  const steps: Step[] = [];
  const roundStarts: number[] = [];
  for (let r = 0; r < rounds; r++) {
    const root = Math.min(high - span, first + r);
    roundStarts.push(beat);
    for (const [i, offset] of offsets.entries()) {
      const beats = i === offsets.length - 1 ? 2 : 1;
      steps.push({
        pitch: note(root + offset, tuning),
        startTime: beat * seconds,
        duration: beats * seconds,
      });
      beat += beats;
    }
    if (r + 1 < rounds) beat += 2;
  }
  const pitches = steps.map((step) => step.pitch!.midi);
  return {
    steps,
    roundStarts,
    seconds,
    countIn,
    duration: beat * seconds,
    low: Math.min(...pitches),
    high: Math.max(...pitches),
  };
}

export interface WarmupSession {
  id: string;
  date: number;
  name: string;
  bpm: number;
  low: number;
  high: number;
  rounds: number;
  assessment?: {
    guide: boolean;
    metronome: boolean;
    tolerance: number;
    tuning: number;
    confidence: number;
    result:
      | ({
          score: number;
          coverage: number;
          notes: NoteScore[];
        } & Partial<TimingAdjustment>)
      | null;
  };
}

// History arrives newest first. Only compare takes with the same musical and scoring conditions.
export function previousWarmupScores(sessions: WarmupSession[]) {
  const last = new Map<string, number>();
  const previous = new Map<string, number>();
  for (const r of [...sessions].reverse()) {
    const a = r.assessment;
    if (!a?.result) continue;
    const key = JSON.stringify([
      r.name,
      r.low,
      r.high,
      r.bpm,
      r.rounds,
      a.guide,
      a.metronome,
      a.tuning,
      a.tolerance,
      a.confidence,
      a.result.scoringVersion ?? "strict-v1",
      a.result.notes.map((n) => n.name),
    ]);
    const earlier = last.get(key);
    if (earlier !== undefined) previous.set(r.id, earlier);
    last.set(key, a.result.score);
  }
  return previous;
}
function validAssessment(a: NonNullable<WarmupSession["assessment"]>) {
  const percent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
  return (
    typeof a.guide === "boolean" &&
    typeof a.metronome === "boolean" &&
    [a.tolerance, a.tuning, a.confidence].every(Number.isFinite) &&
    (a.result === null ||
      (a.result &&
        percent(a.result.score) &&
        percent(a.result.coverage) &&
        Array.isArray(a.result.notes) &&
        a.result.notes.length > 0 &&
        a.result.notes.every(
          (n) =>
            n &&
            typeof n.name === "string" &&
            Number.isFinite(n.seconds) &&
            percent(n.score) &&
            percent(n.coverage),
        )))
  );
}
export function readWarmups(): WarmupSession[] {
  const sessions: WarmupSession[] = [];
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith("pitchroom.warmup."),
    )) {
      try {
        const r = JSON.parse(localStorage.getItem(key) || "null");
        if (
          r &&
          typeof r.name === "string" &&
          typeof r.id === "string" &&
          [r.date, r.bpm, r.low, r.high].every(Number.isFinite) &&
          Number.isInteger(r.rounds) &&
          r.rounds >= 1 &&
          r.rounds <= 3
        ) {
          if (r.assessment && !validAssessment(r.assessment))
            delete r.assessment;
          sessions.push(r);
        }
      } catch {
        /* Skip a damaged entry. */
      }
    }
  } catch {
    /* Storage may be unavailable. */
  }
  return sessions.sort((a, b) => b.date - a.date);
}
