import { midi, transposeOptions, type Song } from "../songs/song";
import type { summary } from "../assessment/report";
import { capoOptions, type Tuning } from "../ukulele/instrument";
import type { Chord } from "../theory/music";
export interface PitchBin {
  pitch: number;
  seconds: number;
  count: number;
  longest: number;
}
export function distribution(song: Song) {
  const bins = new Map<number, PitchBin>();
  let total = 0,
    leaps = 0,
    previous: number | null = null;
  for (const event of song.events) {
    if (event.note === "rest") continue;
    const m = midi(event.note),
      b = bins.get(m) ?? { pitch: m, seconds: 0, count: 0, longest: 0 };
    b.seconds += event.seconds;
    b.count++;
    b.longest = Math.max(b.longest, event.seconds);
    bins.set(m, b);
    total += event.seconds;
    if (previous !== null && Math.abs(previous - m) >= 7) leaps++;
    previous = m;
  }
  const pitches = [...bins.values()].sort((a, b) => a.pitch - b.pitch);
  function quantile(q: number) {
    let t = 0;
    for (const b of pitches) {
      t += b.seconds;
      if (t >= q * total) return b.pitch;
    }
    return pitches.at(-1)!.pitch;
  }
  return {
    pitches,
    total,
    leaps,
    median: quantile(0.5),
    central: [quantile(0.1), quantile(0.9)],
    low: pitches[0].pitch,
    high: pitches.at(-1)!.pitch,
  };
}
type Evidence = Pick<
  ReturnType<typeof summary>,
  "comfortable" | "effortful" | "discomfort" | "sustained" | "repeatable"
>;
export function arrangements(
  song: Song,
  low: number,
  high: number,
  evidence: Evidence | null,
  chords: Chord[],
  maxCapo: number,
  tuning: Tuning,
) {
  const d = distribution(song),
    bounds = transposeOptions(song, low, high);
  function evaluate(
    shift: number,
    octaves: number,
    forms: ReturnType<typeof capoOptions>[number] | null,
  ) {
    let outside = 0,
      rangeCost = 0,
      effortSeconds = 0,
      unknownSeconds = 0,
      discomfortSeconds = 0;
    const unknown: number[] = [],
      effort: number[] = [],
      avoid: number[] = [];
    const offset = shift + 12 * octaves;
    for (const b of d.pitches) {
      const p = b.pitch + offset,
        dist = Math.max(0, low - p, p - high);
      if (dist) {
        outside += b.seconds;
        rangeCost += b.seconds * dist ** 2;
      }
      if (evidence?.discomfort.includes(p)) {
        avoid.push(p);
        discomfortSeconds += b.seconds;
      } else if (evidence?.effortful.includes(p)) {
        effort.push(p);
        effortSeconds += b.seconds;
      } else if (!evidence?.comfortable.includes(p)) {
        unknown.push(p);
        unknownSeconds += b.seconds;
      }
    }
    return {
      shift,
      octaves,
      offset,
      forms,
      within: Math.round(100 * (1 - outside / d.total)),
      unknown,
      effort,
      avoid,
      effortSeconds,
      unknownSeconds,
      discomfortSeconds,
      vocalCost:
        (rangeCost +
          effortSeconds * 3 +
          (evidence ? unknownSeconds * 0.35 : 0)) /
        d.total,
    };
  }
  const all = [];
  for (let shift = -6; shift < 6; shift++) {
    const forms = chords.length
      ? capoOptions(chords, shift, maxCapo, tuning)[0]
      : null;
    for (let octaves = -4; octaves <= 4; octaves++) {
      const offset = shift + 12 * octaves;
      if (offset >= bounds.min && offset <= bounds.max)
        all.push(evaluate(shift, octaves, forms));
    }
  }
  const available = all.filter((a) => !a.avoid.length);
  const ordered = available.sort(
    (a, b) =>
      a.vocalCost - b.vocalCost ||
      Math.abs(a.offset) - Math.abs(b.offset) ||
      Math.abs(a.shift) - Math.abs(b.shift),
  );
  const best = ordered[0] ?? null;
  const easy = chords.length
    ? [...ordered]
        .filter((a) => Number.isFinite(a.forms?.cost))
        .sort(
          (a, b) =>
            a.forms!.cost - b.forms!.cost ||
            a.vocalCost - b.vocalCost ||
            Math.abs(a.offset) - Math.abs(b.offset),
        )[0]
    : null;
  return {
    distribution: d,
    fullFit: bounds.fullFit,
    original: evaluate(
      0,
      0,
      chords.length ? capoOptions(chords, 0, 0, tuning)[0] : null,
    ),
    best,
    easy,
    lower: ordered.find((a) => a.shift === 0 && a.octaves === -1) ?? null,
  };
}
