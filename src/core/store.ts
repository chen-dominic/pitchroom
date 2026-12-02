import type { PracticeSession } from "./music";
export const defaults = {
  low: 48,
  high: 60,
  tuning: 440,
  confidence: 0.93,
  tolerance: 25,
  hold: 0.7,
  volume: 0.45,
  device: "",
  dark: false,
  auto: true,
  saveAudio: true,
  flats: false,
  octave: 3,
};
export type Settings = typeof defaults;
function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem("pitchroom." + key) || "null");
  } catch {
    return null;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem("pitchroom." + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function getSettings(): Settings {
  const raw = read("settings") || {},
    result = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Settings)[])
    if (typeof raw[key] === typeof defaults[key])
      Object.assign(result, { [key]: raw[key] });
  if (result.high < result.low || result.low < 36 || result.high > 84) {
    result.low = defaults.low;
    result.high = defaults.high;
  }
  return result;
}
export function history(): PracticeSession[] {
  const data = read("history");
  return Array.isArray(data)
    ? data.filter(
        (x) =>
          x &&
          typeof x.id === "string" &&
          Number.isFinite(x.first?.cents) &&
          Number.isFinite(x.target) &&
          Number.isFinite(x.date),
      )
    : [];
}
