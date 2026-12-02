import { median, note, pitch, type PitchObservation } from "../core/music";
import { attackMeasurement } from "../training/analysis";

export interface CaptureConfig {
  tuning: number;
  confidence: number;
  tolerance: number;
  durationMs: number;
}
export const rules = {
  version: "sustain-1",
  detector: "Pitchy McLeod / Pitchroom median filter v1",
  fftSamples: 4096,
  minRms: 0.006,
  minHz: 55,
  maxHz: 1500,
  maxGapMs: 125,
  minRunMs: 100,
  sustainMs: 750,
  stableWidthCents: 50,
  jumpSemitones: 6,
};
export const definitions = {
  rawExtremes:
    "Lowest/highest finite in-band raw estimate in the response window, before smoothing. May reflect room noise, playback leakage or octave errors.",
  sustained:
    "Observed rounded pitches held continuously for at least 750 ms within a 50-cent spread. Suspected target-octave substitutions are excluded.",
  repeatable:
    "The target was sustained and within tolerance for at least 750 continuous ms on two separate attempts with matching recorded conditions.",
  comfortable:
    "User rated a matched sustained target 1 or 2. Effort 3 or 4 and excessive effort/discomfort describe attempted targets even when unmatched.",
  medianHz: "Median reliable filtered frequency, Hz.",
  medianMidi: "Median reliable fractional MIDI pitch.",
  signedCents: "Median signed error relative to target, cents.",
  absoluteCents: "Median absolute target error, cents.",
  initialCents:
    "Median signed error during the first 110 ms of the first reliable run.",
  settledCents:
    "Median signed error of the final 200 ms window of the last reliable run if its spread is at most 45 cents.",
  enterMs:
    "Time from first reliable frame to start of first continuous 55 ms interval within tolerance.",
  stableMs:
    "Time from first reliable frame to confirmation of a 200 ms hold within a 45-cent spread, on or off target.",
  voicedMs:
    "Sum of adjacent reliable frame intervals within continuous runs. Missing time is excluded.",
  longestStableMs:
    "Longest continuous window within a 50-cent spread around one rounded note. Descriptive for a straight-tone exercise.",
  withinVoicedPct:
    "Percent of reliable voiced time with both interval endpoints inside tolerance.",
  withinWindowPct:
    "In-tolerance time divided by full instructed window, percent.",
  coveragePct:
    "Reliable voiced time divided by full instructed window, percent.",
  spreadCents: "90th minus 10th percentile of reliable pitch in cents.",
  driftCents:
    "Median of last 200 ms minus median of first 200 ms in cents, requiring at least 400 ms in a single uninterrupted run.",
  medianConfidence: "Median Pitchy clarity among reliable frames, unitless.",
  interruptions:
    "Breaks between reliable runs caused by gaps or rejected frames.",
  jumps: "Adjacent filtered pitch changes greater than six semitones.",
  quality:
    "Matched means a sustained target within tolerance for 750 continuous ms. Limited means reliable pitch with no validated match. Insufficient means no reliable run.",
  trace:
    "Milliseconds from response cue. rawHz is the unsmoothed detector output; hz is filtered display frequency. RMS expresses relative microphone level. Reliable requires a continuous accepted run.",
};

const round = (v: number) => Math.round(v * 1000) / 1000;
export function middle(values: (number | null)[]) {
  const valid = values.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  return valid.length ? round(median(valid)) : null;
}
function percentile(sorted: number[], fraction: number) {
  const i = (sorted.length - 1) * fraction,
    low = Math.floor(i);
  return sorted[low] + (sorted[Math.ceil(i)] - sorted[low]) * (i - low);
}
export function measure(
  obs: PitchObservation[],
  start: number,
  targetMidi: number,
  config: CaptureConfig,
) {
  const { tuning, tolerance, confidence, durationMs } = config;
  const target = note(targetMidi, tuning);
  const octaveSubstitution = (n: number) =>
    n !== targetMidi && (n - targetMidi) % 12 === 0;
  const frames = obs.filter(
    (f, i) =>
      Number.isFinite(f.time) &&
      f.time >= start &&
      f.time <= start + durationMs &&
      (!i || f.time > obs[i - 1].time),
  );
  const inBand = (v: number | null | undefined): v is number =>
    typeof v === "number" &&
    Number.isFinite(v) &&
    v >= rules.minHz &&
    v <= rules.maxHz;
  const raw = frames
    .filter((f) => inBand(f.rawHz))
    .sort((a, b) => a.rawHz! - b.rawHz!);
  const runs: PitchObservation[][] = [];
  const jumpBoundaries = new Set<number>();
  let run: PitchObservation[] = [],
    jumps = 0;
  const flush = () => {
    if (run.length >= 3 && run.at(-1)!.time - run[0].time >= rules.minRunMs)
      runs.push(run);
    run = [];
  };
  for (const f of frames) {
    if (
      !inBand(f.hz) ||
      !(f.clarity >= confidence) ||
      (f.rms !== undefined && !(f.rms >= rules.minRms))
    ) {
      flush();
      continue;
    }
    const prev = run.at(-1);
    if (prev && f.time - prev.time > rules.maxGapMs) flush();
    else if (
      prev &&
      Math.abs(12 * Math.log2(f.hz / prev.hz!)) > rules.jumpSemitones
    ) {
      jumps++;
      jumpBoundaries.add(f.time);
      flush();
    }
    run.push(f);
  }
  flush();
  const accepted = runs.flat(),
    reliable = new Set(accepted);
  const sustained = new Set<number>();
  let voiced = 0,
    inside = 0,
    longest = 0,
    matched = false,
    enterMs: number | null = null,
    stableMs: number | null = null,
    initialCents: number | null = null,
    settledCents: number | null = null;
  for (const group of runs) {
    const midi = group.map((f) => pitch(f.hz!, tuning)),
      err = midi.map((m) => (m - targetMidi) * 100);
    const attack = attackMeasurement(
      group,
      targetMidi,
      tuning,
      tolerance,
      confidence,
    );
    const offset = group[0].time - accepted[0].time;
    if (initialCents === null) initialCents = attack?.initial ?? null;
    settledCents = attack?.settled ?? null;
    if (enterMs === null && attack?.enterMs != null)
      enterMs = offset + attack.enterMs;
    if (stableMs === null && attack?.stableMs != null)
      stableMs = offset + attack.stableMs;
    let left = 0,
      onTargetStart = 0;
    for (let i = 0; i < group.length; i++) {
      const dt = i ? group[i].time - group[i - 1].time : 0;
      voiced += dt;
      if (Math.abs(err[i]) <= tolerance + 1e-7) {
        if (i && Math.abs(err[i - 1]) <= tolerance + 1e-7) inside += dt;
      } else onTargetStart = i + 1;
      const n = Math.round(midi[i]);
      while (left < i) {
        const window = midi.slice(left, i + 1);
        if (
          Math.round(midi[left]) === n &&
          (Math.max(...window) - Math.min(...window)) * 100 <=
            rules.stableWidthCents &&
          window.every((m) => Math.round(m) === n)
        )
          break;
        left++;
      }
      const duration = group[i].time - group[left].time;
      longest = Math.max(longest, duration);
      if (duration >= rules.sustainMs && !octaveSubstitution(n))
        sustained.add(n);
      const since = Math.max(left, onTargetStart);
      if (
        since <= i &&
        n === targetMidi &&
        group[i].time - group[since].time >= rules.sustainMs
      )
        matched = true;
    }
  }
  const errors = accepted.map((f) => (pitch(f.hz!, tuning) - targetMidi) * 100);
  const sorted = [...errors].sort((a, b) => a - b);
  const extreme = (f: PitchObservation | undefined) => {
    if (!f) return null;
    const midi = pitch(f.rawHz!, tuning),
      flags: string[] = [];
    if (
      !reliable.has(f) ||
      !inBand(f.hz) ||
      Math.abs(pitch(f.hz, tuning) - midi) > 0.5
    )
      flags.push("unconfirmed frame");
    if (f.clarity < confidence) flags.push("low confidence");
    if (
      runs.some(
        (group) => jumpBoundaries.has(group[0].time) && group.includes(f),
      )
    )
      flags.push("pitch jump before this segment");
    if (octaveSubstitution(Math.round(midi)))
      flags.push("possible octave substitution");
    if (!sustained.has(Math.round(midi))) flags.push("no sustained support");
    return {
      hz: round(f.rawHz!),
      midi: round(midi),
      timeMs: round(f.time - start),
      confidence: f.clarity,
      flags,
    };
  };
  const first = accepted[0],
    last = accepted.at(-1);
  const drift =
    first && last && runs.length === 1 && last.time - first.time >= 400
      ? median(errors.filter((_, i) => accepted[i].time >= last.time - 200)) -
        median(errors.filter((_, i) => accepted[i].time <= first.time + 200))
      : null;
  const metrics = {
    medianHz: middle(accepted.map((f) => f.hz)),
    medianMidi: middle(accepted.map((f) => pitch(f.hz!, tuning))),
    signedCents: middle(errors),
    absoluteCents: middle(errors.map(Math.abs)),
    initialCents,
    settledCents,
    enterMs: enterMs === null ? null : round(enterMs),
    stableMs: stableMs === null ? null : round(stableMs),
    voicedMs: frames.length ? round(voiced) : null,
    longestStableMs: accepted.length ? round(longest) : null,
    withinVoicedPct: voiced ? round((inside / voiced) * 100) : null,
    withinWindowPct: frames.length ? round((inside / durationMs) * 100) : null,
    coveragePct: frames.length ? round((voiced / durationMs) * 100) : null,
    spreadCents: sorted.length
      ? round(percentile(sorted, 0.9) - percentile(sorted, 0.1))
      : null,
    driftCents: drift === null ? null : round(drift),
    medianConfidence: middle(accepted.map((f) => f.clarity)),
    reliableFrames: accepted.length,
    unreliableFrames: frames.length - accepted.length,
    interruptions: runs
      .slice(1)
      .filter((group) => !jumpBoundaries.has(group[0].time)).length,
    jumps,
  };
  return {
    result: {
      target: { midi: targetMidi, name: target.name, hz: target.frequency },
      metrics,
      quality: matched
        ? ("matched" as const)
        : accepted.length
          ? ("limited" as const)
          : ("insufficient" as const),
      rawLow: extreme(raw[0]),
      rawHigh: extreme(raw.at(-1)),
      sustained: [...sustained].sort((a, b) => a - b),
    },
    trace: frames.map((f) => ({
      timeMs: round(f.time - start),
      rawHz: f.rawHz ?? null,
      rawMidi: inBand(f.rawHz) ? round(pitch(f.rawHz, tuning)) : null,
      hz: f.hz,
      midi: inBand(f.hz) ? round(pitch(f.hz, tuning)) : null,
      confidence: f.clarity,
      rms: f.rms ?? null,
      voiced: f.hz !== null,
      reliable: reliable.has(f),
      targetMidi,
    })),
  };
}
export type Measurement = ReturnType<typeof measure>["result"];
export type Trace = ReturnType<typeof measure>["trace"];
