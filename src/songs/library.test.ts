import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { bundled, songKey, validateSong } from "./song";
import { readLibrary, saveLibraryEntry } from "./storage";

beforeEach(() => {
  const values: Record<string, string> = {};
  vi.stubGlobal(
    "localStorage",
    Object.defineProperties(values, {
      getItem: { value: (key: string) => values[key] ?? null },
      setItem: {
        value: (key: string, value: string) => {
          values[key] = value;
        },
      },
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());
it("edits a bundled title and cover in place across reads", () => {
  const entry = readLibrary()[0];
  const song = validateSong({
    ...entry.song,
    title: "My arrangement",
    imageUrl: "https://example.org/cover.jpg",
  });
  saveLibraryEntry(song, entry);
  expect(readLibrary()).toHaveLength(bundled.length);
  expect(readLibrary()[0]).toEqual({ ...entry, song });
  expect(bundled[0].title).toBe(entry.song.title);
});
it("retains the identity of a renamed legacy import and permits importing the original again", () => {
  const song = { ...bundled[0], title: "Old import" };
  localStorage.setItem(
    "pitchroom.song.v1." + songKey(song),
    JSON.stringify(song),
  );
  const entry = readLibrary().at(-1)!;
  saveLibraryEntry({ ...song, title: "Updated" }, entry);
  saveLibraryEntry(song);
  expect(
    readLibrary()
      .filter((e) => e.song.title === "Updated")
      .map((e) => e.id),
  ).toEqual([entry.id]);
  expect(
    readLibrary().filter((e) => e.song.title === "Old import"),
  ).toHaveLength(1);
});
it("rejects duplicate names and edits to an out-of-date copy", () => {
  const [first, second] = readLibrary();
  expect(() => saveLibraryEntry(second.song, first)).toThrow(/already exists/);
  saveLibraryEntry({ ...first.song, title: "Changed" }, first);
  expect(() => saveLibraryEntry(first.song, first)).toThrow(/another tab/);
});
it("accepts empty artwork and rejects unsupported image URLs", () => {
  expect(
    validateSong({ ...bundled[0], imageUrl: "" }).imageUrl,
  ).toBeUndefined();
  expect(() =>
    validateSong({ ...bundled[0], imageUrl: "data:text/html,hello" }),
  ).toThrow(/http/);
});
