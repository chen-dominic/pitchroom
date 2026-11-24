import { bundled, validateSong, songKey, type Song } from "./song";
import type { SongResult } from "./scoring";
const library = "pitchroom.song.v1.",
  results = "pitchroom.singthrough.v1.";
function records<T>(prefix: string, parse: (v: unknown) => T): T[] {
  const values: T[] = [];
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith(prefix),
    )) {
      try {
        values.push(parse(JSON.parse(localStorage.getItem(key) ?? "null")));
      } catch {
        /* Retain other readable entries. */
      }
    }
  } catch {
    /* Storage may be disabled. */
  }
  return values;
}
export interface LibraryEntry {
  id: string;
  song: Song;
  artwork?: string;
}
export function readLibrary(): LibraryEntry[] {
  const entries = new Map<string, LibraryEntry>();
  bundled.forEach((song, index) => {
    const id = "starter:" + songKey(song);
    entries.set(id, { id, song, artwork: "/cover-" + index + ".jpg" });
  });
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith(library),
    )) {
      try {
        // Earlier imports used the original title and section as their storage ID.
        const id = key.slice(library.length);
        const song = validateSong(
          JSON.parse(localStorage.getItem(key) ?? "null"),
        );
        entries.set(id, { ...entries.get(id), id, song });
      } catch {
        /* Skip an unreadable entry independently. */
      }
    }
  } catch {
    /* Bundled songs remain available without storage. */
  }
  return [...entries.values()];
}
export function saveLibraryEntry(song: Song, original?: LibraryEntry) {
  const entries = readLibrary();
  if (
    entries.some(
      (e) => e.id !== original?.id && songKey(e.song) === songKey(song),
    )
  )
    throw Error("A song with this title and section already exists.");
  if (
    original &&
    JSON.stringify(entries.find((e) => e.id === original.id)?.song) !==
      JSON.stringify(original.song)
  )
    throw Error(
      "This song changed in another tab. Reopen the editor to load the latest version.",
    );
  const id = original?.id ?? crypto.randomUUID();
  localStorage.setItem(library + id, JSON.stringify(song));
  return id;
}
export const readSongResults = () =>
  records(results, (raw) => {
    const r = raw as SongResult;
    if (
      !r ||
      typeof r.id !== "string" ||
      typeof r.title !== "string" ||
      typeof r.section !== "string" ||
      !Number.isFinite(r.date) ||
      !Number.isFinite(r.score) ||
      !Number.isFinite(r.coverage) ||
      !Array.isArray(r.notes)
    )
      throw Error();
    return r;
  }).sort((a, b) => b.date - a.date);
export function storeSongResult(r: SongResult) {
  try {
    localStorage.setItem(results + r.id, JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}
