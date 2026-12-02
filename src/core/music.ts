export interface MusicalNote {
  midi: number;
  name: string;
  frequency: number;
}
export interface NoteEvent {
  pitch: MusicalNote;
  startTime: number;
  duration: number;
  metadata?: Record<string, unknown>;
}
export interface PitchObservation {
  rawHz?: number | null;
  rms?: number;
  time: number;
  hz: number | null;
  clarity: number;
}
export interface PitchMatchResult {
  midi: number;
  cents: number;
  correct: boolean;
}
export interface PracticeSession {
  id: string;
  group: string;
  date: number;
  mode: "Practice" | "Ear training";
  target: number;
  conditions?: { tuning: number; tolerance: number; hold: number };
  first: PitchMatchResult;
  corrected?: PitchMatchResult;
}
const sharp = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const flat = "C D♭ D E♭ E F G♭ G A♭ A B♭ B".split(" ");
export const frequency = (midi: number, tuning = 440) =>
  tuning * 2 ** ((midi - 69) / 12);
export const pitch = (hz: number, tuning = 440) =>
  69 + 12 * Math.log2(hz / tuning);
export function note(midi: number, tuning = 440, flats = false): MusicalNote {
  const n = Math.round(midi);
  return {
    midi: n,
    name:
      (flats ? flat : sharp)[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1),
    frequency: frequency(n, tuning),
  };
}
export const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
};
export const score = (
  midi: number,
  target: number,
  tolerance: number,
): PitchMatchResult => ({
  midi,
  cents: (midi - target) * 100,
  correct: Math.abs(midi - target) * 100 <= tolerance + 1e-8,
});
export function targetRangeHigh(low: number, high: number, beginner: boolean) {
  return beginner ? Math.min(high, low + 12) : high;
}
export function randomTarget(
  low: number,
  high: number,
  beginner: boolean,
  previous?: number,
) {
  const top = targetRangeHigh(low, high, beginner);
  const notes = Array.from({ length: top - low + 1 }, (_, i) => low + i).filter(
    (n) => top === low || n !== previous,
  );
  return notes[Math.floor(Math.random() * notes.length)];
}
// Each window requires consecutive observations. A dropped frame, silence or drift restarts the hold.
export class StableHold {
  samples: number[] = [];
  start = 0;
  last = 0;
  progress = 0;
  reset() {
    this.samples = [];
    this.progress = 0;
  }
  push(
    time: number,
    midi: number | null,
    seconds: number,
    target?: number,
    tolerance = 25,
  ) {
    if (
      midi === null ||
      !Number.isFinite(midi) ||
      (target !== undefined && !score(midi, target, tolerance).correct)
    ) {
      this.reset();
      return null;
    }
    if (
      time - this.last > 130 ||
      (this.samples.length && Math.abs(midi - median(this.samples)) > 0.45)
    )
      this.reset();
    if (!this.samples.length) this.start = time;
    this.last = time;
    this.samples.push(midi);
    this.progress = Math.min(1, (time - this.start) / (seconds * 1000));
    return this.progress === 1 ? median(this.samples) : null;
  }
}
