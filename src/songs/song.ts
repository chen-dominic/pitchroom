import catalog from "./catalog.json";
import { note, type MusicalNote } from "../core/music";
export interface Song {
  version: 1;
  title: string;
  imageUrl?: string;
  section: string;
  events: { note: string; seconds: number; syllable?: string }[];
}
export interface Step {
  contour?: { at: number; midi: number }[];
  pitch: MusicalNote | null;
  startTime: number;
  duration: number;
  syllable?: string;
}
export function midi(name: string) {
  const m = /^([A-G])([#b♯♭]?)([0-8])$/.exec(name);
  if (!m) return NaN;
  const naturals: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  return (
    (+m[3] + 1) * 12 +
    naturals[m[1]] +
    ({ "#": 1, "♯": 1, b: -1, "♭": -1, "": 0 }[m[2]] ?? 0)
  );
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function field(value: unknown, name: string, max: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > max ||
    /[\r\n]/.test(value)
  )
    throw Error(name + " must be a single line of 1–" + max + " characters.");
  return value.trim();
}
export function validateSong(raw: unknown): Song {
  if (!object(raw) || raw.version !== 1)
    throw Error("Use a single snippet object with version set to 1.");
  const title = field(raw.title, "Title", 100),
    section = field(raw.section, "Section", 100);
  if (
    !Array.isArray(raw.events) ||
    !raw.events.length ||
    raw.events.length > 256
  )
    throw Error("Include 1–256 events in playback order.");
  let duration = 0,
    voiced = false;
  const events = raw.events.map((item, index) => {
    const label = "Event " + (index + 1);
    if (!object(item) || typeof item.note !== "string")
      throw Error(label + " needs a note name or rest.");
    const name = item.note.trim(),
      n = midi(name);
    if (name !== "rest" && (!Number.isFinite(n) || n < 33 || n > 89))
      throw Error(label + " needs a pitch between A1 and F6, or rest.");
    if (
      typeof item.seconds !== "number" ||
      !Number.isFinite(item.seconds) ||
      item.seconds < 0.1 ||
      item.seconds > 20
    )
      throw Error(label + " needs a duration of 0.1–20 seconds.");
    duration += item.seconds;
    voiced ||= name !== "rest";
    return {
      note: name,
      seconds: item.seconds,
      ...(item.syllable !== undefined
        ? { syllable: field(item.syllable, label + " syllable", 32) }
        : {}),
    };
  });
  if (!voiced || duration > 120.000001)
    throw Error(
      "Include at least one pitched event and keep the snippet within 120 seconds.",
    );
  let imageUrl: string | undefined;
  if (raw.imageUrl !== undefined && raw.imageUrl !== "") {
    imageUrl = field(raw.imageUrl, "Cover image URL", 2048);
    let url: URL;
    try {
      url = new URL(imageUrl);
    } catch {
      throw Error(
        "Enter a complete image URL beginning with https:// or http://.",
      );
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw Error("Use an http or https image URL without login details.");
  }
  return {
    version: 1,
    title,
    section,
    events,
    ...(imageUrl ? { imageUrl } : {}),
  };
}
export const bundled = catalog.map(validateSong);
export const songKey = (s: Pick<Song, "title" | "section">) =>
  JSON.stringify([s.title.toLowerCase(), s.section.toLowerCase()]);
export function timeline(
  song: Song,
  shift: number,
  tuning = 440,
  flats = false,
): Step[] {
  let time = 0;
  return song.events.map((e) => {
    const step = {
      pitch:
        e.note === "rest" ? null : note(midi(e.note) + shift, tuning, flats),
      duration: e.seconds,
      startTime: time,
      syllable: e.syllable,
    };
    time += e.seconds;
    return step;
  });
}
export function transposeOptions(song: Song, low: number, high: number) {
  const notes = song.events
    .filter((e) => e.note !== "rest")
    .map((e) => ({ m: midi(e.note), weight: e.seconds }));
  const bottom = Math.min(...notes.map((e) => e.m)),
    top = Math.max(...notes.map((e) => e.m));
  const min = 33 - bottom,
    max = 89 - top;
  let best = 0,
    cost = Infinity;
  for (let offset = min; offset <= max; offset++) {
    const penalty = notes.reduce(
      (sum, { m, weight }) =>
        sum + weight * Math.max(0, low - m - offset, m + offset - high) ** 2,
      0,
    );
    if (
      penalty < cost ||
      (penalty === cost && Math.abs(offset) < Math.abs(best))
    ) {
      cost = penalty;
      best = offset;
    }
  }
  return { min, max, best, bottom, top, fullFit: cost === 0 };
}
export const shiftLabel = (n: number) => (n > 0 ? "+" + n : String(n));
export const secondsLabel = (n: number) => Number(n.toFixed(2)) + " s";
export const songPrompt = `Create a Pitchroom song-practice snippet for [SONG TITLE, SECTION, AND VOCAL PART].
Return one JSON object matching the example below, with no surrounding commentary. Use version 1, a title, a section, and an ordered events array. Supply a single melodic line. Use scientific pitch names such as C4, F#3 or Bb3 (A1 through F6), or "rest". Each event has a numeric duration in seconds (0.1–20). Use a separate event for each attack, even when neighboring pitches repeat. An optional short "syllable" can be a neutral sound like "da". Use a single event for a sustained syllable. Include rests for pauses. Limit the snippet to 256 events and 120 seconds.
Use a known melody or a supplied score if available. Label an approximate study in the section field if pitches or timings are estimated. Ask for source material if you cannot identify the phrase.
Example shape (replace the example content):
{"version":1,"title":"Repeated-note study","section":"Opening","events":[{"note":"C4","seconds":0.3,"syllable":"da"},{"note":"C4","seconds":0.3,"syllable":"da"},{"note":"C4","seconds":1.2,"syllable":"dum"},{"note":"rest","seconds":0.4}]}`;
