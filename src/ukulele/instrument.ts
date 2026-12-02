import { chord, tones, pc, transpose, type Chord } from "../theory/music";
export const tunings = {
  "High G": [67, 60, 64, 69],
  "Low G": [55, 60, 64, 69],
};
export type Tuning = keyof typeof tunings;
export function sounding(tuning: Tuning, frets: number[], capo = 0) {
  return tunings[tuning].flatMap((open, i) =>
    frets[i] >= 0 ? [open + capo + frets[i]] : [],
  );
}
export function validShape(c: Chord, tuning: Tuning, frets: number[]) {
  if (
    frets.length !== 4 ||
    frets.some((f) => !Number.isInteger(f) || f < -1 || f > 15)
  )
    return false;
  const ns = sounding(tuning, frets),
    pcs = ns.map(pc),
    required = tones(c);
  return (
    required.every((n) => pcs.includes(n)) &&
    pcs.every((n) => required.includes(n) || n === c.bass) &&
    (c.bass === null || pc(Math.min(...ns)) === c.bass)
  );
}
const cache = new Map<string, ReturnType<typeof findShapes>>();
function findShapes(c: Chord, tuning: Tuning) {
  const pcs = tones(c),
    options = tunings[tuning].map((open) =>
      Array.from({ length: 9 }, (_, f) => f).filter(
        (f) => pcs.includes(pc(open + f)) || pc(open + f) === c.bass,
      ),
    );
  const found: { frets: number[]; cost: number }[] = [];
  function visit(frets: number[]) {
    if (frets.length < 4) {
      for (const f of [...options[frets.length], -1]) visit([...frets, f]);
      return;
    }
    if (!validShape(c, tuning, frets)) return;
    const pressed = frets.filter((f) => f > 0),
      high = Math.max(0, ...pressed),
      spread = pressed.length ? high - Math.min(...pressed) : 0;
    if (spread > 3) return;
    found.push({
      frets,
      cost:
        high * 0.6 +
        spread +
        pressed.length +
        frets.filter((f) => f < 0).length * 6,
    });
  }
  visit([]);
  return found.sort((a, b) => a.cost - b.cost).slice(0, 4);
}
export function shapes(c: Chord, tuning: Tuning) {
  const key = [c.root, c.quality, c.bass, tuning].join(":");
  if (!cache.has(key)) cache.set(key, findShapes(c, tuning));
  return cache.get(key)!;
}
export function capoOptions(
  chords: Chord[],
  shift: number,
  maxCapo: number,
  tuning: Tuning,
) {
  return Array.from({ length: maxCapo + 1 }, (_, capo) => {
    const forms = chords.map((c) => transpose(c, shift - capo));
    const costs = forms.map((c) => shapes(c, tuning)[0]?.cost ?? Infinity);
    return {
      capo,
      forms,
      cost: costs.reduce((a, b) => a + b, 0) / Math.max(1, costs.length),
    };
  }).sort((a, b) => a.cost - b.cost || a.capo - b.capo);
}
export const librarySymbols = [
  "C",
  "Am",
  "F",
  "G",
  "G7",
  "Dm",
  "Em",
  "A",
  "D",
  "B♭",
  "E7",
  "Cmaj7",
  "Dm7",
  "Csus4",
  "C/E",
];
export const libraryChords = librarySymbols.map(chord);
// A shared finger may span strings at the same fret when intervening
// strings are stopped at that fret or higher.
export function fingering(frets: number[]) {
  const fingers = frets.map(() => 0),
    barres: string[] = [];
  let finger = 0;
  for (const fret of [...new Set(frets.filter((f) => f > 0))].sort(
    (a, b) => a - b,
  )) {
    for (let i = 0; i < 4; i++) {
      if (frets[i] !== fret || fingers[i]) continue;
      fingers[i] = ++finger;
      let last = i;
      for (let j = i + 1; j < 4 && frets[j] >= fret; j++)
        if (frets[j] === fret) {
          fingers[j] = finger;
          last = j;
        }
      if (last > i)
        barres.push(
          "finger " +
            finger +
            " across strings " +
            (4 - i) +
            "–" +
            (4 - last) +
            " at fret " +
            fret,
        );
    }
  }
  return { fingers, barres };
}
