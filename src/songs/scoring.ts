import { pitch, type PitchObservation } from "../core/music";
import type { Step } from "./song";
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
}
export class SongScorer {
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
  finish() {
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
      ? { notes, score: pct(on, possible), coverage: pct(voiced, possible) }
      : null;
  }
}
