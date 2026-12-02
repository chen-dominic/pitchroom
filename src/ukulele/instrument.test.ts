import { it, expect } from "vitest";
import {
  tunings,
  sounding,
  shapes,
  validShape,
  capoOptions,
  libraryChords,
  fingering,
} from "./instrument";
import { parseSheet, plausibleKeys } from "./sheet";
import { chord, symbol, transpose, pc } from "../theory/music";
it("preserves physical string order, reentrant voicing and capo pitch", () => {
  expect(sounding("High G", [0, 0, 0, 3])).toEqual([67, 60, 64, 72]);
  expect(sounding("Low G", [0, 0, 0, 3], 2)).toEqual([57, 62, 66, 74]);
  expect(validShape(chord("C/G"), "Low G", [0, 0, 0, 3])).toBe(true);
  expect(validShape(chord("C/G"), "High G", [0, 0, 0, 3])).toBe(false);
  expect(validShape(chord("C/E"), "High G", [0, 0, 0, 3])).toBe(false);
});
it("finds playable alternatives and checks all library diagrams against each tuning", () => {
  for (const t of Object.keys(tunings) as (keyof typeof tunings)[])
    for (const c of libraryChords) {
      const options = shapes(c, t);
      expect(options.length).toBeGreaterThan(0);
      expect(options.every((x) => validShape(c, t, x.frets))).toBe(true);
    }
  expect(fingering([2, 2, 2, 0]).barres).toHaveLength(1);
  expect(fingering([2, 0, 2, 0]).barres).toHaveLength(0);
});
it("keeps the same sounding chords across shape and capo alternatives", () => {
  const original = [chord("Bb"), chord("F/A")];
  const options = capoOptions(original, -2, 5, "High G");
  for (const o of options)
    o.forms.forEach((c, i) => {
      expect(pc(c.root + o.capo)).toBe(transpose(original[i], -2).root);
      if (c.bass !== null)
        expect(pc(c.bass + o.capo)).toBe(transpose(original[i], -2).bass);
    });
  expect(options[0].cost).toBeLessThanOrEqual(options.at(-1)!.cost);
});
it("preserves text while expanding labeled repeats and durations", () => {
  const raw = "Verse x2\n[C]my [Am:2]phrase\nChorus\nF | G/B";
  const s = parseSheet(raw);
  expect(s.changes.map((c) => symbol(c.chord))).toEqual([
    "C",
    "Am",
    "C",
    "Am",
    "F",
    "G/B",
  ]);
  expect(s.changes[1].beats).toBe(2);
  expect(s.render(-2)).toBe("Verse x2\n[B♭]my [Gm:2]phrase\nChorus\nE♭ | F/A");
  for (const bad of ["", "C G:0", "[C]Hi [Am", "C H7", "Verse", "C:4:2"])
    expect(() => parseSheet(bad)).toThrow();
});
it("exposes relative-key ambiguity and cadence evidence", () => {
  const options = plausibleKeys(parseSheet("Am F C G").changes);
  expect(
    options.find((k) => k.root === "A" && k.mode === "natural minor")
      ?.compatible,
  ).toBe(4);
  expect(
    options.find((k) => k.root === "C" && k.mode === "major")?.compatible,
  ).toBe(4);
  expect(plausibleKeys(parseSheet("Dm G7 C").changes)[0]).toMatchObject({
    root: "C",
    mode: "major",
    cadences: 1,
  });
});
