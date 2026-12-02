import { note, pitch, StableHold, type PitchObservation } from "../core/music";
import type { StudioAudio } from "../audio/input";
import type { Step } from "../songs/song";

export async function countIn(audio: StudioAudio, volume: number) {
  const start = await audio.playPhrase(
    [0, 1, 2].map((startTime) => ({
      pitch: note(85),
      startTime,
      duration: 0.055,
    })),
    volume * 0.65,
  );
  return start === null ? null : start + 3000;
}
export const countNumber = (remainingSeconds: number) =>
  Math.max(1, Math.min(3, Math.ceil(remainingSeconds)));
export const glides = [
  {
    name: "Falsetto descent",
    cue: "Start on the upper note in a light, easy oo. Stay there for a moment, then let it slide down on one breath. Keep the same gentle volume as the sound changes.",
    shape: [1, 1, 0, 0],
    timing: [0, 0.22, 0.82, 1],
  },
  {
    name: "Chest to head and back",
    cue: "Begin with an easy speaking-like hum. Glide up on oo and let the sound lighten through the middle. Turn around gently and listen for a connected return.",
    shape: [0, 0, 1, 1, 0],
    timing: [0, 0.14, 0.52, 0.63, 1],
  },
  {
    name: "Lip-trill bridge",
    cue: "Start a soft brr on the lower note. Let your lips flutter through the rise and fall. If the flutter stops, try the same slide on a hum.",
    shape: [0, 1, 0],
    timing: [0, 0.5, 1],
  },
];
export function glideStep(
  index: number,
  low: number,
  high: number,
  tuning: number,
  seconds: number,
): Step {
  const g = glides[index];
  const contour = g.shape.map((v, i) => ({
    at: g.timing[i],
    midi: low + v * (high - low),
  }));
  return {
    pitch: note(contour[0].midi, tuning),
    duration: seconds,
    startTime: 0,
    contour,
  };
}
export class RangeHold {
  private hold = new StableHold();
  constructor(
    private tuning: number,
    private confidence: number,
  ) {}
  observe(o: PitchObservation) {
    const m =
      o.hz && o.hz > 0 && Number.isFinite(o.hz) && o.clarity >= this.confidence
        ? pitch(o.hz, this.tuning)
        : null;
    return this.hold.push(o.time, m, 0.75);
  }
  get progress() {
    return this.hold.progress;
  }
}
export interface RangeReading {
  midi: number;
  comfortable: boolean;
}
export interface RangeResult {
  v: 1;
  date: number;
  readings: RangeReading[];
}
export function rangeSummary(readings: RangeReading[]) {
  const comfortable = readings.filter((r) => r.comfortable).map((r) => r.midi);
  const heard = readings.map((r) => r.midi);
  return {
    heard: heard.length ? [Math.min(...heard), Math.max(...heard)] : null,
    comfortable: comfortable.length
      ? [Math.min(...comfortable), Math.max(...comfortable)]
      : null,
  };
}
export function readRange(): RangeResult | null {
  try {
    const r = JSON.parse(localStorage.getItem("pitchroom.range.v1") ?? "null");
    return r?.v === 1 &&
      Number.isFinite(r.date) &&
      Array.isArray(r.readings) &&
      r.readings.length &&
      r.readings.every(
        (x: RangeReading) =>
          x && Number.isInteger(x.midi) && typeof x.comfortable === "boolean",
      )
      ? r
      : null;
  } catch {
    return null;
  }
}
