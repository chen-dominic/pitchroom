import { median, pitch, type PitchObservation } from "./music";
import type { Settings } from "./store";

export const holdMs = 3000;
export interface HoldTake {
  id: string;
  date: number;
  target: number;
  tuning: number;
  tolerance: number;
  confidence: number;
  frames: number;
  durationMs: number;
  onset: number;
  drift: number;
  spread: number;
  inTune: number;
  absoluteError: number;
  bias: number;
}

// Analyze only a continuous voiced segment. Off-target pitches still count.
export class HoldCapture {
  private samples: { time: number; cents: number }[] = [];
  constructor(
    private target: number,
    private settings: Settings,
  ) {}
  push(observation: PitchObservation) {
    const { time, hz, clarity } = observation;
    if (
      !hz ||
      !Number.isFinite(hz) ||
      hz <= 0 ||
      clarity < this.settings.confidence
    ) {
      this.samples = [];
      return null;
    }
    const previous = this.samples.at(-1);
    if (previous && (time <= previous.time || time - previous.time > 130))
      this.samples = [];
    this.samples.push({
      time,
      cents: 100 * (pitch(hz, this.settings.tuning) - this.target),
    });
    if (this.duration < holdMs) return null;
    const values = this.samples.map((s) => s.cents);
    const ordered = [...values].sort((a, b) => a - b);
    const onset = median(
      this.samples
        .filter((s) => s.time - this.samples[0].time <= 250)
        .map((s) => s.cents),
    );
    const end = median(
      this.samples.filter((s) => time - s.time <= 250).map((s) => s.cents),
    );
    const take: HoldTake = {
      id: crypto.randomUUID(),
      date: Date.now(),
      target: this.target,
      tuning: this.settings.tuning,
      tolerance: this.settings.tolerance,
      confidence: this.settings.confidence,
      frames: values.length,
      durationMs: this.duration,
      onset,
      drift: end - onset,
      spread:
        ordered[Math.floor((values.length - 1) * 0.9)] -
        ordered[Math.floor((values.length - 1) * 0.1)],
      inTune:
        (100 *
          values.filter((v) => Math.abs(v) <= this.settings.tolerance + 1e-8)
            .length) /
        values.length,
      absoluteError:
        values.reduce((total, v) => total + Math.abs(v), 0) / values.length,
      bias: median(values),
    };
    this.samples = [];
    return take;
  }
  get duration() {
    return this.samples.length
      ? this.samples[this.samples.length - 1].time - this.samples[0].time
      : 0;
  }
}

const prefix = "pitchroom.hold.";
export function readHolds(): HoldTake[] {
  const result: HoldTake[] = [];
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith(prefix),
    )) {
      try {
        const take = JSON.parse(localStorage.getItem(key) || "null");
        if (
          take &&
          typeof take.id === "string" &&
          [
            "date",
            "target",
            "frames",
            "tuning",
            "tolerance",
            "confidence",
            "durationMs",
            "onset",
            "drift",
            "spread",
            "inTune",
            "absoluteError",
            "bias",
          ].every((field) => Number.isFinite(take[field]))
        )
          result.push(take);
      } catch {
        /* Skip an unreadable entry and retain other takes. */
      }
    }
  } catch {
    /* Measurements can still be exported during this visit. */
  }
  return result.sort((a, b) => b.date - a.date);
}
export function saveHold(take: HoldTake) {
  try {
    localStorage.setItem(prefix + take.id, JSON.stringify(take));
    return true;
  } catch {
    return false;
  }
}
export function signed(cents: number) {
  const rounded = Math.round(cents);
  return (rounded > 0 ? "+" : "") + rounded + " ¢";
}
