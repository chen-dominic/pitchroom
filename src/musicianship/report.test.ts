import { afterEach, it, expect, vi } from "vitest";
import { defaults } from "../core/store";
import {
  readActivity,
  recordActivity,
  practiceFocus,
  type Activity,
} from "./activity";
import { musicReport, musicMarkdown } from "./report";
import { levels, question, suggestedLevel, vocalAnswer } from "./drills";
const row: Activity = {
  v: 1,
  id: "a",
  date: 10,
  kind: "Hear an interval",
  topic: "third down",
  assistance: "Listening",
  correct: false,
  round: "r",
  tryNumber: 1,
  detail: "Guessed a step",
  cents: null,
  target: 52,
  heard: null,
  confidence: "Guessing",
  sessionId: "s",
  clip: null,
};
afterEach(() => vi.unstubAllGlobals());
it("exports the same filtered denominator and evidence in JSON and Markdown", () => {
  const rows = [
    row,
    { ...row, id: "b", tryNumber: 2, correct: true },
    { ...row, date: 2 },
    { ...row, sessionId: "elsewhere" },
    { ...row, kind: "Lesson" as const },
  ];
  const r = musicReport(
    rows,
    {
      since: 5,
      period: "Selected period",
      kind: "Hear an interval",
      session: "s",
    },
    defaults,
    [],
    [],
    [],
    new Date(20),
  );
  expect(r.sampleSize).toBe(2);
  expect(r.groups).toHaveLength(2);
  expect(r.activity.every((a) => a.heard === null)).toBe(true);
  expect(r.melody.recall).toEqual([]);
  expect(musicMarkdown(r)).toContain("2 saved musicianship observations");
  expect(musicMarkdown(r)).toContain("Guessed a step");
});
it("separates assistance, retries and scarce samples for adaptive practice", () => {
  const group = Array.from({ length: 5 }, (_, i) => ({
    ...row,
    id: String(i),
  }));
  expect(practiceFocus(group, 0)?.focus).toBe("Relative pitch");
  expect(practiceFocus(group.slice(0, 4), 0)).toBeNull();
  expect(
    practiceFocus(
      [
        ...group.slice(0, 2),
        ...group.slice(2).map((a) => ({ ...a, tryNumber: 2 })),
      ],
      0,
    ),
  ).toBeNull();
  expect(practiceFocus(group, 11)).toBeNull();
  expect(
    practiceFocus(
      [{ ...row, kind: "Sing an arpeggio", effort: "Too difficult" }],
      0,
    )?.focus,
  ).toBe("Listening only");
});
it("reads intact records independently and keeps this visit usable without storage", () => {
  const db: Record<string, string> = {
    "pitchroom.musicianship.v1.old": JSON.stringify(row),
    "pitchroom.musicianship.v1.broken": "{",
    "pitchroom.musicianship.v1.future": JSON.stringify({ ...row, v: 9 }),
  };
  vi.stubGlobal("localStorage", {
    ...db,
    getItem: (k: string) => db[k],
    setItem: () => {
      throw Error("full");
    },
  });
  expect(readActivity().filter((a) => a.id === "a")).toEqual([row]);
  expect(
    recordActivity({
      kind: "Lesson",
      topic: "Temporary lesson",
      assistance: "Guided",
      correct: true,
      detail: "Done",
    }),
  ).toBe(false);
  expect(readActivity().some((a) => a.topic === "Temporary lesson")).toBe(true);
});
it("advances one listening level only on varied first tries and respects reported effort", () => {
  const wins = Array.from({ length: 8 }, (_, i) => ({
    ...row,
    level: levels[0],
    correct: true,
    topic: i % 2 ? "second up" : "fifth down",
  }));
  expect(suggestedLevel(wins, "Hear an interval", "Musical context")).toBe(
    levels[1],
  );
  expect(
    suggestedLevel(wins.slice(0, 7), "Hear an interval", "Musical context"),
  ).toBe(levels[0]);
  expect(
    suggestedLevel(
      wins.map((a) => ({ ...a, level: levels[1], effort: "Too difficult" })),
      "Hear an interval",
      "Musical context",
    ),
  ).toBe(levels[0]);
});
it("keeps multi-note vocal phrases in range and verifies chord functions", () => {
  for (const l of levels)
    for (const kind of ["Echo scale degrees", "Sing an arpeggio"] as const) {
      const q = question(kind, l, 48, 60)!;
      expect(q.phrase!.length).toBeGreaterThan(1);
      expect(q.phrase!.every((n) => n >= 48 && n <= 60)).toBe(true);
      expect(question(kind, l, 52, 52)).toBeNull();
    }
  const change = question("Follow a chord change", levels[0], 55, 55)!;
  expect(change.events.length).toBe(2);
  expect(vocalAnswer("Follow a chord change", 55, 67).correct).toBe(true);
  const listen = question("Hear a chord tone", levels[0], 48, 60)!;
  expect(listen.vocal).toBe(false);
  expect(listen.choices).toContain(listen.answer);
  expect(question("Resolve to the tonic", levels[0], 48, 48)?.target).toBe(48);
});
