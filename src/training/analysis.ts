import { median, note, pitch, type PitchObservation } from "../core/music";
import type { Step } from "../songs/song";

/** Each row is a composed phrase, in semitones from its starting key. */
const phrases = [
  [
    [0, 2],
    [2, 0],
    [0, 0],
    [0, 1],
  ],
  [
    [0, 2, 4],
    [3, 2, 0],
    [0, 3, 0],
    [4, 2, 4],
  ],
  [
    [0, 2, 4, 2, 0],
    [5, 3, 2, 0],
    [0, 0, 3, 2],
    [0, 4, 5, 2],
  ],
  [
    [0, 5, 4, 2, 0],
    [7, 4, 0, 2],
    [0, 3, 7, 5, 3],
    [0, 7, 5, 4, 0],
  ],
  [
    [0, 4, 7, 12, 7, 4, 0],
    [7, 7, 5, 3, 2, 0],
    [0, 2, 3, 7, 5, 2, 0],
    [0, 5, 4, 2, 7, 4, 0],
  ],
];
export function makeMelody(
  level: number,
  low: number,
  high: number,
  tuning: number,
  variant: number,
): Step[] {
  const patterns = phrases[Math.max(0, Math.min(4, level - 1))];
  const fitting = patterns.filter((p) => Math.max(...p) <= high - low);
  const offsets = fitting.length
    ? fitting[variant % fitting.length]
    : patterns[variant % patterns.length].map((n) =>
        Math.round(
          (n * (high - low)) /
            Math.max(1, ...patterns[variant % patterns.length]),
        ),
      );
  const room = high - low - Math.max(...offsets);
  const root = low + (variant % (room + 1));
  let startTime = 0;
  return offsets.map((n, i) => {
    const duration = level === 5 ? [0.6, 0.3, 0.3, 0.9, 0.6][i % 5] : 0.65;
    const step = { pitch: note(root + n, tuning), startTime, duration };
    startTime += duration + (level === 5 && i === 2 ? 0.3 : 0);
    return step;
  });
}
export interface SungNote {
  midi: number;
  start: number;
  end: number;
}
interface Frame {
  m: number;
  t: number;
}
function voicedRuns(
  obs: PitchObservation[],
  tuning: number,
  confidence: number,
) {
  const runs: Frame[][] = [];
  let current: Frame[] = [];
  let last = -Infinity;
  for (const o of obs) {
    if (!Number.isFinite(o.time) || o.time <= last) continue;
    if (
      o.time - last > 125 ||
      !o.hz ||
      !Number.isFinite(o.hz) ||
      o.hz <= 0 ||
      !(o.clarity >= confidence)
    )
      current = [];
    last = o.time;
    if (
      !o.hz ||
      !Number.isFinite(o.hz) ||
      o.hz <= 0 ||
      !(o.clarity >= confidence)
    )
      continue;
    if (!current.length) runs.push(current);
    current.push({ m: pitch(o.hz, tuning), t: o.time });
  }
  return runs;
}
export function segmentNotes(
  obs: PitchObservation[],
  tuning: number,
  confidence: number,
): SungNote[] {
  const notes: SungNote[] = [];
  for (const run of voicedRuns(obs, tuning, confidence)) {
    let group: Frame[] = [];
    function flush() {
      if (group.length >= 3 && group.at(-1)!.t - group[0].t >= 75) {
        const midi = median(group.map((f) => f.m));
        const last = notes.at(-1);
        if (
          last &&
          Math.abs(last.midi - midi) < 0.5 &&
          group[0].t - last.end < 110
        )
          last.end = group.at(-1)!.t;
        else notes.push({ midi, start: group[0].t, end: group.at(-1)!.t });
      }
      group = [];
    }
    for (const f of run) {
      if (
        group.length &&
        Math.abs(f.m - Math.round(median(group.slice(-3).map((x) => x.m)))) >
          0.65
      )
        flush();
      group.push(f);
    }
    flush();
  }
  return notes;
}

// Edit-distance alignment. A distant substitution is cheaper than deleting and inserting.
function align(
  target: number[],
  sung: number[],
  shift: number,
  octaveIndependent = false,
) {
  const cells = Array.from(
    { length: target.length + 1 },
    () => new Float64Array(sung.length + 1),
  );
  const moves = cells.map((row) => new Uint8Array(row.length));
  for (let i = 1; i <= target.length; i++) cells[i][0] = i;
  for (let j = 1; j <= sung.length; j++) cells[0][j] = j;
  for (let i = 1; i <= target.length; i++)
    for (let j = 1; j <= sung.length; j++) {
      const delta = Math.abs(target[i - 1] + shift - sung[j - 1]);
      const distance = octaveIndependent
        ? Math.min(delta % 12, 12 - (delta % 12))
        : delta;
      const match = cells[i - 1][j - 1] + Math.min(1.7, distance);
      const drop = cells[i - 1][j] + 1,
        extra = cells[i][j - 1] + 1;
      cells[i][j] = Math.min(match, drop, extra);
      moves[i][j] = cells[i][j] === match ? 0 : cells[i][j] === drop ? 1 : 2;
    }
  const pairs: { target: number; sung: number }[] = [];
  let i = target.length,
    j = sung.length;
  while (i && j) {
    const move = moves[i][j];
    if (move === 0) pairs.push({ target: --i, sung: --j });
    else if (move === 1) i--;
    else j--;
  }
  return { cost: cells[target.length][sung.length], pairs: pairs.reverse() };
}
export function recallScore(
  target: number[],
  notes: SungNote[],
  tolerance: number,
) {
  if (!notes.length || !target.length) return null;
  const sung = notes.map((n) => n.midi);
  const absolute = align(target, sung, 0);
  const shifts = new Set(
    target.flatMap((n) => sung.map((m) => Math.round(m - n))),
  );
  let relative = absolute,
    bestShift = 0;
  const costs = [{ shift: 0, cost: absolute.cost }];
  for (const shift of shifts) {
    if (shift === 0) continue;
    const candidate = align(target, sung, shift);
    costs.push({ shift, cost: candidate.cost });
    if (candidate.cost < relative.cost) {
      relative = candidate;
      bestShift = shift;
    }
  }
  const length = Math.max(target.length, sung.length);
  const hits = absolute.pairs.filter(
    (p) => Math.abs(sung[p.sung] - target[p.target]) * 100 <= tolerance + 1e-7,
  ).length;
  let intervals = 0;
  relative.pairs.forEach((p, i) => {
    const prev = relative.pairs[i - 1];
    if (
      prev &&
      p.sung === prev.sung + 1 &&
      p.target === prev.target + 1 &&
      Math.abs(
        sung[p.sung] -
          sung[prev.sung] -
          (target[p.target] - target[prev.target]),
      ) *
        100 <=
        2 * tolerance + 1e-7
    )
      intervals++;
  });
  return {
    absolute: Math.round((100 * hits) / length),
    relative:
      target.length > 1 && sung.length > 1
        ? Math.round((100 * intervals) / (length - 1))
        : null,
    comparison: compareAlignment(
      target,
      sung,
      tolerance,
      relative,
      bestShift,
      costs,
    ),
    pairs: absolute.pairs,
    missed: target.length - absolute.pairs.length,
    extra: sung.length - absolute.pairs.length,
  };
}

function compareAlignment(
  target: number[],
  sung: number[],
  tolerance: number,
  relative: ReturnType<typeof align>,
  bestShift: number,
  costs: { shift: number; cost: number }[],
) {
  const within = (delta: number) => Math.abs(delta) * 100 <= tolerance + 1e-7;
  const pairs = relative.pairs.map((p) => ({
    ...p,
    residualCents: Math.round(
      (sung[p.sung] - target[p.target] - bestShift) * 100,
    ),
  }));
  const support = relative.pairs.filter((p) =>
    within(sung[p.sung] - target[p.target] - bestShift),
  );
  const alternatives = costs
    .filter((x) => x.shift !== bestShift && x.cost <= relative.cost + 0.5)
    .map((x) => x.shift);
  const denominator = Math.max(target.length, sung.length);
  const reliable =
    support.length >= 3 &&
    support.length / denominator >= 0.65 &&
    new Set(support.map((p) => target[p.target])).size >= 2 &&
    !alternatives.length;
  const folded = align(target, sung, 0, true);
  let octaveSwitches = 0,
    contourChanges = 0;
  const offsets: number[] = [];
  folded.pairs.forEach((p, i) => {
    const delta = sung[p.sung] - target[p.target],
      octave = Math.round(delta / 12);
    if (!within(delta - 12 * octave)) return;
    offsets.push(octave);
    const prev = folded.pairs[i - 1];
    if (!prev || prev.sung + 1 !== p.sung || prev.target + 1 !== p.target)
      return;
    const prior = sung[prev.sung] - target[prev.target],
      last = Math.round(prior / 12);
    if (!within(prior - last * 12)) return;
    if (last !== octave) octaveSwitches++;
    if (
      Math.sign(target[p.target] - target[prev.target]) !==
      Math.sign(Math.round(sung[p.sung]) - Math.round(sung[prev.sung]))
    )
      contourChanges++;
  });
  return {
    version: "melody-alignment-v1" as const,
    offset: reliable ? bestShift : null,
    evidence: reliable ? "supported" : "limited",
    support: support.length,
    observations: sung.length,
    alternatives,
    pairs,
    missing: target.length - pairs.length,
    extra: sung.length - pairs.length,
    relativePitchPct: Math.round((100 * support.length) / denominator),
    pitchClassPct: Math.round((100 * offsets.length) / denominator),
    octaveSwitches,
    contourChanges,
    consistentOctaves:
      offsets.length >= 3 &&
      offsets.length / denominator >= 0.65 &&
      new Set(offsets).size === 1
        ? offsets[0]
        : null,
  };
}
export function attackMeasurement(
  obs: PitchObservation[],
  target: number,
  tuning: number,
  tolerance: number,
  confidence: number,
) {
  const frames = voicedRuns(obs, tuning, confidence).find(
    (r) => r.length >= 3 && r.at(-1)!.t - r[0].t >= 65,
  );
  if (!frames) return null;
  const t0 = frames[0].t;
  const cents = frames.map((f) => (f.m - target) * 100);
  const initial = median(cents.filter((_, i) => frames[i].t - t0 <= 110));
  let entered: number | null = null,
    stable: number | null = null,
    settled: number | null = null,
    withinStart = 0;
  for (let i = 0; i < frames.length; i++) {
    if (Math.abs(cents[i]) > tolerance + 1e-7) withinStart = i + 1;
    else if (entered === null && frames[i].t - frames[withinStart].t >= 55)
      entered = frames[withinStart].t - t0;
    let j = i;
    while (j > 0 && frames[i].t - frames[j].t < 200) j--;
    const window = cents.slice(j, i + 1);
    if (
      frames[i].t - frames[j].t >= 200 &&
      Math.max(...window) - Math.min(...window) <= 45
    ) {
      if (stable === null) stable = frames[i].t - t0;
      settled = median(window);
    } else settled = null;
  }
  return {
    initial: Math.round(initial),
    settled: settled === null ? null : Math.round(settled),
    enterMs: entered,
    stableMs: stable,
    low: Math.round(Math.min(...cents)),
    high: Math.round(Math.max(...cents)),
    corrected: settled !== null && Math.abs(initial) - Math.abs(settled) >= 40,
  };
}

// Both sequences are chronological. Pair each detectable onset to at most one target.
export function rhythmScore(
  steps: Step[],
  sung: SungNote[],
  start: number,
  windowMs = 150,
) {
  const targets = steps.filter((s) => s.pitch);
  if (!targets.length || !sung.length) return null;
  let i = 0,
    j = 0,
    hits = 0;
  while (i < targets.length && j < sung.length) {
    const error = sung[j].start - start - targets[i].startTime * 1000;
    if (error < -windowMs) j++;
    else if (error > windowMs) i++;
    else {
      hits++;
      i++;
      j++;
    }
  }
  return Math.round((100 * hits) / Math.max(targets.length, sung.length));
}
