import { note } from "../core/music";
import type { Step } from "../songs/song";
// Sequential groups of simultaneous pitches. Empty groups are measured rests.
export interface HarmonyEvent {
  pitches: number[];
  seconds: number;
}
export function harmonyTracks(events: HarmonyEvent[], tuning: number) {
  const tracks: Step[][] = [[]];
  let duration = 0;
  for (const event of events) {
    if (
      !Number.isFinite(event.seconds) ||
      event.seconds <= 0 ||
      event.pitches.length > 12 ||
      event.pitches.some((p) => !Number.isFinite(p) || p < 0 || p > 127)
    )
      throw Error("Invalid harmony event.");
    event.pitches.forEach((midi, i) => {
      (tracks[i] ??= []).push({
        pitch: note(midi, tuning),
        startTime: duration,
        duration: event.seconds,
      });
    });
    duration += event.seconds;
  }
  return { tracks, duration };
}
