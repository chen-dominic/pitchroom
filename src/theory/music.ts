import { note } from "../core/music";

export const pc = (n: number) => ((n % 12) + 12) % 12;
const letters = ["C", "D", "E", "F", "G", "A", "B"];
const naturals = [0, 2, 4, 5, 7, 9, 11];
export const roots = [
  "C",
  "D♭",
  "D",
  "E♭",
  "E",
  "F",
  "F♯",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
];
const circle = [
  "C♭",
  "G♭",
  "D♭",
  "A♭",
  "E♭",
  "B♭",
  "F",
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "F♯",
  "C♯",
];
export const circleOfFifths = [
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "F♯",
  "D♭",
  "A♭",
  "E♭",
  "B♭",
  "F",
];
export function pitchClass(name: string) {
  const m = /^([A-G])([♭b]{1,2}|[#♯]{1,2})?$/.exec(name);
  if (!m) throw Error("Unknown pitch name: " + name);
  const accidental = m[2] ?? "";
  return pc(
    naturals[letters.indexOf(m[1])] +
      (/[b♭]/.test(accidental) ? -1 : 1) * accidental.length,
  );
}
export function scientificName(midi: number, spelling: string) {
  const offset =
    naturals[letters.indexOf(spelling[0])] +
    (spelling.includes("♭") ? -1 : 1) * (spelling.length - 1);
  return spelling + (Math.floor((Math.round(midi) - offset) / 12) - 1);
}
export const pitchName = (n: number, flats = false) =>
  note(pc(n) + 60, 440, flats).name.slice(0, -1);
function spell(n: number, letter: number) {
  const i = letter % 7,
    delta = pc(n - naturals[i] + 6) - 6;
  return letters[i] + (delta < 0 ? "♭" : "♯").repeat(Math.abs(delta));
}
export const patterns = {
  major: [0, 2, 4, 5, 7, 9, 11],
  "natural minor": [0, 2, 3, 5, 7, 8, 10],
  "harmonic minor": [0, 2, 3, 5, 7, 8, 11],
};
export type Mode = keyof typeof patterns;
export function scale(tonic: string, mode: Mode) {
  const root = pitchClass(tonic),
    letter = letters.indexOf(tonic[0]);
  return patterns[mode].map((v, i) => ({
    pc: pc(root + v),
    name: spell(root + v, letter + i),
    degree: i + 1,
    offset: v,
  }));
}
export function keyInfo(tonic: string, mode: Mode) {
  const notes = scale(tonic, mode),
    minor = mode !== "major";
  const relative = notes[minor ? 2 : 5].name;
  const signature = circle.indexOf(minor ? relative : notes[0].name);
  return {
    relative: relative + (minor ? " major" : " minor"),
    parallel: tonic + (minor ? " major" : " minor"),
    signature: signature < 0 ? null : signature - 7,
  };
}
export const intervals = [
  "unison",
  "minor second",
  "major second",
  "minor third",
  "major third",
  "perfect fourth",
  "tritone",
  "perfect fifth",
  "minor sixth",
  "major sixth",
  "minor seventh",
  "major seventh",
  "octave",
];
export function intervalName(distance: number) {
  const n = Math.abs(distance),
    octaves = Math.floor(n / 12);
  if (n <= 12) return intervals[n];
  if (n % 12 === 0) return octaves + " octaves";
  return (
    octaves + " octave" + (octaves === 1 ? "" : "s") + " + " + intervals[n % 12]
  );
}
export const chordTypes = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  "6": [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
};
export type Quality = keyof typeof chordTypes;
export interface Chord {
  root: number;
  spelling: string;
  quality: Quality;
  bass: number | null;
  bassName: string | null;
}
const aliases: Record<string, Quality> = {
  M: "",
  maj: "",
  major: "",
  min: "m",
  minor: "m",
  "-": "m",
  "+": "aug",
  "°": "dim",
  "°7": "dim7",
  ø7: "m7b5",
  M7: "maj7",
  Δ7: "maj7",
  min7: "m7",
  "-7": "m7",
  sus: "sus4",
};
export function chord(symbol: string): Chord {
  const match = /^([A-Ga-g])([#b]?)([^/\s]*)(?:\/([A-Ga-g])([#b]?))?$/.exec(
    symbol.trim().replaceAll("♯", "#").replaceAll("♭", "b"),
  );
  if (!match)
    throw Error(
      "Unsupported chord symbol “" + symbol + "”. Try C, F#m7 or G/B.",
    );
  const suffix = match[3];
  const quality = Object.hasOwn(chordTypes, suffix)
    ? (suffix as Quality)
    : Object.hasOwn(aliases, suffix)
      ? aliases[suffix]
      : undefined;
  if (quality === undefined)
    throw Error("Unsupported chord quality in “" + symbol + "”.");
  const label = (l: string, a: string) =>
    l.toUpperCase() + a.replace("#", "♯").replace("b", "♭");
  const spelling = label(match[1], match[2]),
    bassName = match[4] ? label(match[4], match[5]) : null;
  return {
    root: pitchClass(spelling),
    spelling,
    quality,
    bass: bassName ? pitchClass(bassName) : null,
    bassName,
  };
}
export const symbol = (c: Chord) =>
  c.spelling + c.quality + (c.bassName ? "/" + c.bassName : "");
export const tones = (c: Chord) =>
  chordTypes[c.quality].map((x) => pc(c.root + x));
export function chordNames(c: Chord) {
  return chordTypes[c.quality].map((v, i) =>
    spell(
      c.root + v,
      letters.indexOf(c.spelling[0]) +
        (i === 1 && v === 2
          ? 1
          : i === 1 && v === 5
            ? 3
            : i === 3 && v === 14
              ? 8
              : i === 3 && c.quality.endsWith("6")
                ? 5
                : i * 2),
    ),
  );
}
export function transpose(c: Chord, shift: number, flats = true): Chord {
  if (pc(shift) === 0) return c;
  const root = pc(c.root + shift),
    bass = c.bass === null ? null : pc(c.bass + shift);
  return {
    ...c,
    root,
    spelling: pitchName(root, flats),
    bass,
    bassName: bass === null ? null : pitchName(bass, flats),
  };
}
export function voicing(c: Chord, octave: number, inversion = 0) {
  const pitches = chordTypes[c.quality].map(
    (n) => (octave + 1) * 12 + c.root + n,
  );
  for (let i = 0; i < inversion % pitches.length; i++) {
    const first = pitches.shift()!;
    pitches.push(first + 12 * Math.ceil((pitches.at(-1)! - first + 1) / 12));
  }
  if (c.bass !== null && pc(pitches[0]) !== c.bass)
    pitches.unshift(pitches[0] - pc(pitches[0] - c.bass));
  return pitches;
}
export function diatonic(tonic: string, mode: Mode): Chord[] {
  const notes = scale(tonic, mode);
  return notes.map((root, i) => {
    const third = pc(notes[(i + 2) % 7].pc - root.pc),
      fifth = pc(notes[(i + 4) % 7].pc - root.pc);
    const quality: Quality =
      fifth === 6 ? "dim" : fifth === 8 ? "aug" : third === 3 ? "m" : "";
    return {
      root: root.pc,
      spelling: root.name,
      quality,
      bass: null,
      bassName: null,
    };
  });
}
export function roman(c: Chord, tonic: string, mode: Mode) {
  const i = scale(tonic, mode).findIndex((x) => x.pc === c.root);
  if (i < 0) return null;
  const degree = ["I", "II", "III", "IV", "V", "VI", "VII"][i];
  const small = chordTypes[c.quality][1] === 3;
  return (
    (small ? degree.toLowerCase() : degree) +
    (c.quality.startsWith("dim")
      ? "°" + c.quality.slice(3)
      : small
        ? c.quality.slice(1)
        : c.quality === "aug"
          ? "+"
          : c.quality)
  );
}
export function relation(midi: number, c: Chord, tonic: string, mode: Mode) {
  const n = pc(Math.round(midi)),
    index = tones(c).indexOf(n),
    degree = scale(tonic, mode).find((x) => x.pc === n);
  const role = ["root", "third", "fifth", "seventh"][index];
  const title =
    index < 0
      ? degree
        ? "Non-chord scale tone"
        : "Outside this scale"
      : index === 1 && c.quality.startsWith("sus")
        ? "Suspended chord tone"
        : index === 3 && /6|add/.test(c.quality)
          ? "Added chord tone"
          : "Chord " + role;
  const detail =
    index === 0
      ? "The root gives this chord its name."
      : index === 1 && chordTypes[c.quality][1] === 4
        ? "The major third gives this chord its major sound."
        : index === 1 && chordTypes[c.quality][1] === 3
          ? "The minor third gives this chord its minor sound."
          : index >= 0
            ? "This pitch belongs to the chord. Try holding it as the harmony changes."
            : degree
              ? "This scale tone can add movement. Listen as you move to a nearby chord tone."
              : "This pitch adds a chromatic color. Listen for where you want it to resolve.";
  return {
    name:
      index >= 0
        ? chordNames(c)[index]
        : (degree?.name ?? pitchName(n, tonic.includes("♭"))),
    degree: degree?.degree ?? null,
    title,
    detail,
  };
}
