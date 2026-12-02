import { describe, it, expect } from "vitest";
import {
  pc,
  pitchClass,
  chord,
  chordNames,
  scale,
  roman,
  keyInfo,
  intervalName,
  tones,
  transpose,
  symbol,
  voicing,
  diatonic,
  relation,
  circleOfFifths,
} from "./music";
describe("pitch identity and diatonic spelling", () => {
  it("normalizes negative pitches, octave equivalents and descending compound intervals", () => {
    expect(pc(-13)).toBe(11);
    expect(pc(60)).toBe(pc(48));
    expect(pitchClass("A#")).toBe(pitchClass("B♭"));
    expect(intervalName(-7)).toBe("perfect fifth");
    expect(intervalName(14)).toBe("1 octave + major second");
  });
  it("spells major, natural minor and harmonic minor by letter", () => {
    expect(scale("F", "major").map((n) => n.name)).toEqual([
      "F",
      "G",
      "A",
      "B♭",
      "C",
      "D",
      "E",
    ]);
    expect(scale("A", "natural minor").map((n) => n.offset)).toEqual([
      0, 2, 3, 5, 7, 8, 10,
    ]);
    expect(scale("F♯", "harmonic minor").at(-1)?.name).toBe("E♯");
    expect(keyInfo("D", "natural minor")).toMatchObject({
      relative: "F major",
      parallel: "D major",
      signature: -1,
    });
    expect(new Set(circleOfFifths.map(pitchClass)).size).toBe(12);
  });
  it.each([
    ["F#m7", "F♯m7"],
    ["Bbmaj7/D", "B♭maj7/D"],
    ["CΔ7", "Cmaj7"],
    ["E-7", "Em7"],
    ["Gsus", "Gsus4"],
    ["D°", "Ddim"],
    ["Cadd9", "Cadd9"],
  ])("parses %s", (input, expected) =>
    expect(symbol(chord(input))).toBe(expected),
  );
  it.each([
    "H",
    "Cmaj9",
    "Am//G",
    "C7susbogus",
    "C/B/C",
    "Cconstructor",
    "C majorish",
  ])("rejects unsupported %s", (s) => expect(() => chord(s)).toThrow());
  it("preserves slash bass on transposition and inversion", () => {
    expect(symbol(transpose(chord("C/E"), -2))).toBe("B♭/D");
    expect(voicing(chord("C/E"), 3)).toEqual([40, 48, 52, 55]);
    expect(voicing(chord("Dm7"), 3, 1)).toEqual([53, 57, 60, 62]);
    expect(chordNames(chord("Ebmaj7"))).toEqual(["E♭", "G", "B♭", "D"]);
  });
  it("builds key chords, numerals and educational relationships", () => {
    expect(diatonic("C", "major").map(symbol)).toEqual([
      "C",
      "Dm",
      "Em",
      "F",
      "G",
      "Am",
      "Bdim",
    ]);
    expect(roman(chord("Dm7"), "C", "major")).toBe("ii7");
    expect(roman(chord("G7"), "C", "major")).toBe("V7");
    expect(tones(chord("Caug"))).toEqual([0, 4, 8]);
    expect(relation(52, chord("C"), "C", "major")).toMatchObject({
      degree: 3,
      title: "Chord third",
    });
    expect(relation(50, chord("C"), "C", "major").title).toBe(
      "Non-chord scale tone",
    );
    expect(relation(49, chord("C"), "C", "major").title).toBe(
      "Outside this scale",
    );
  });
});
