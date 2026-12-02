import { pitch, type PitchObservation } from "../core/music";
import type { Step } from "./song";
import { recallScore, segmentNotes } from "../training/analysis";
export const RESPONSE_TAIL_SECONDS = 0.25;
export interface TimingAdjustment {
  scoringVersion: "response-offset-v1";
  responseDelayMs: number;
  rawScore: number;
}
export interface NoteScore {
  name: string;
  seconds: number;
  score: number;
  coverage: number;
}
export interface SongResult {
  id: string;
  date: number;
  title: string;
  section: string;
  shift: number;
  tolerance: number;
  tuning: number;
  score: number;
  coverage: number;
  notes: NoteScore[];
  melodyComparison?: NonNullable<ReturnType<typeof recallScore>>["comparison"];
  scoringVersion?: TimingAdjustment["scoringVersion"];
  responseDelayMs?: number;
  rawScore?: number;
}
export class SongScorer {
  private observations: PitchObservation[] = [];
  private bins: { on: number; voiced: number }[];
  private previous: { sec: number; hz: number | null } | null = null;
  constructor(
    private steps: Step[],
    private start: number,
    private tuning: number,
    private tolerance: number,
    private confidence: number,
  ) {
    this.bins = steps.map(() => ({ on: 0, voiced: 0 }));
  }
  // Credit only measured time. Cap the footprint of a frame after a browser stall.
  observe(o: PitchObservation) {
    const end = this.steps.at(-1)!;
    if (
      o.time < this.start ||
      o.time >
        this.start +
          (end.startTime + end.duration + RESPONSE_TAIL_SECONDS) * 1000
    )
      return;
    if (this.observations.length && o.time <= this.observations.at(-1)!.time)
      return;
    this.observations.push(o);
  }
  private scoreFrame(o: PitchObservation) {
    const sec = (o.time - this.start) / 1000;
    if (sec < 0 || (this.previous && sec <= this.previous.sec)) return;
    this.advance(sec);
    this.previous = {
      sec,
      hz:
        o.hz &&
        o.hz > 0 &&
        Number.isFinite(o.hz) &&
        o.clarity >= this.confidence
          ? o.hz
          : null,
    };
  }
  private advance(until: number) {
    const prev = this.previous;
    if (!prev?.hz) return;
    const end = Math.min(until, prev.sec + 0.08),
      observed = pitch(prev.hz, this.tuning);
    this.steps.forEach((s, i) => {
      if (!s.pitch) return;
      const overlap =
        Math.min(end, s.startTime + s.duration) -
        Math.max(prev.sec, s.startTime);
      if (overlap <= 0) return;
      this.bins[i].voiced += overlap;
      if (Math.abs(observed - s.pitch.midi) * 100 <= this.tolerance + 1e-8)
        this.bins[i].on += overlap;
    });
  }
  private calculate(delayMs: number) {
    this.bins = this.steps.map(() => ({ on: 0, voiced: 0 }));
    this.previous = null;
    for (const o of this.observations)
      this.scoreFrame({ ...o, time: o.time - delayMs });
    const last = this.steps[this.steps.length - 1];
    this.advance(last.startTime + last.duration);
    this.previous = null;
    let possible = 0,
      on = 0,
      voiced = 0;
    const pct = (n: number, d: number) =>
      Math.min(100, Math.round((100 * n) / d));
    const notes = this.steps.flatMap((s, i) => {
      if (!s.pitch) return [];
      const b = this.bins[i];
      possible += s.duration;
      on += b.on;
      voiced += b.voiced;
      return [
        {
          name: s.pitch.name,
          seconds: s.duration,
          score: pct(b.on, s.duration),
          coverage: pct(b.voiced, s.duration),
        },
      ];
    });
    return voiced > 0
      ? {
          notes,
          score: pct(on, possible),
          coverage: pct(voiced, possible),
          exactScore: (100 * on) / possible,
        }
      : null;
  }
  // Optional retrospective phrase analysis. Timed scoring uses the original bins.
  compareMelody() {
    const target = this.steps.flatMap((s) => (s.pitch ? [s.pitch.midi] : []));
    if (target.length > 64) return undefined;
    const notes = segmentNotes(this.observations, this.tuning, this.confidence);
    if (notes.length > 96) return undefined;
    return recallScore(target, notes, this.tolerance)?.comparison;
  }
  finish() {
    const raw = this.calculate(0);
    let best = raw,
      delay = 0;
    // Estimate one offset for the whole take. No per-note time warping.
    const distinct = new Set(
      this.steps.flatMap((s) => (s.pitch ? [s.pitch.midi] : [])),
    );
    if (distinct.size >= 2) {
      for (let ms = 10; ms <= RESPONSE_TAIL_SECONDS * 1000; ms += 10) {
        const candidate = this.calculate(ms);
        if (
          candidate &&
          candidate.exactScore > (best?.exactScore ?? 0) + 1e-7
        ) {
          const supported = new Set(
            candidate.notes.flatMap((n) =>
              n.score >= 50 && (n.seconds * n.coverage) / 100 >= 0.1
                ? [n.name]
                : [],
            ),
          );
          if (supported.size >= 2) {
            best = candidate;
            delay = ms;
          }
        }
      }
    }
    // Small score fluctuations do not establish evidence of a response delay.
    if (!best || best.exactScore - (raw?.exactScore ?? 0) < 2) {
      best = raw;
      delay = 0;
    }
    if (!best) return null;
    return {
      notes: best.notes,
      score: best.score,
      coverage: best.coverage,
      scoringVersion: "response-offset-v1" as const,
      responseDelayMs: delay,
      rawScore: raw?.score ?? 0,
    };
  }
}
