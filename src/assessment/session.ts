import { quickTarget } from "./rangeSearch";
import { save } from "../core/store";
import type { StudioAudio } from "../audio/input";
import {
  rules,
  type CaptureConfig,
  type Measurement,
  type Trace,
} from "./measure";

export const efforts = [
  "Very easy and natural",
  "Comfortable and controlled",
  "Manageable with concentration",
  "Difficult or significant effort",
  "Excessive effort or strain",
];
export const coordinations = [
  "Chest-like or speech-like",
  "Light but connected",
  "Mixed-like",
  "Head-like",
  "Airy or falsetto-like",
  "Uncertain",
];
export const tags = [
  "Breathy",
  "Clear",
  "Connected",
  "Unstable",
  "Sudden voice break",
  "Throat tension",
  "Jaw tension",
  "Required more volume",
  "Required a vowel adjustment",
  "Felt natural",
  "Unsure",
  "Discomfort",
];
export const vowels = ["Ah", "Ee", "Oo", "Oh", "Mum", "Hum", "Woo"];
export const modes = [
  "Quick range exploration",
  "Vocal comfort map",
  "Three-note check-in",
  "Quick range test",
] as const;
export type Mode = (typeof modes)[number];
export type Direction = "Starting note" | "Ascending" | "Descending";
export interface Annotation {
  effort: number | null;
  coordination: string;
  tags: string[];
  text: string;
}
export const blankAnnotation = (): Annotation => ({
  effort: null,
  coordination: "",
  tags: [],
  text: "",
});
export interface Conditions {
  vowel: string;
  volume: string;
  other: string;
  output: string;
  distanceCm: number | null;
}
export interface Attempt {
  id: string;
  date: number;
  index: number;
  direction: Direction;
  result: Measurement;
  annotation: Annotation;
  config: CaptureConfig;
  input: ReturnType<StudioAudio["inputConditions"]> & {
    deviceAlias: string | null;
  };
  searchMs?: number;
  earnedMs?: number;
  rangeMatch?: "nearest-note";
  recordingId: string | null;
  hasTrace: boolean;
}
export interface Session {
  v: 1;
  id: string;
  date: number;
  mode: Mode;
  guidedRange?: boolean;
  plan: { midi: number; direction: Direction }[];
  cursor: number;
  status: "open" | "partial" | "complete";
  skips: number[];
  attempts: Attempt[];
  conditions: Conditions;
  config: CaptureConfig;
  detector: typeof rules;
  journal: string;
  saveAudio: boolean;
  saveTrace: boolean;
  glide: boolean;
}
export function planNotes(
  low: number,
  center: number,
  high: number,
  upFirst: boolean,
  mode: Mode,
) {
  const below = Array.from({ length: center - low }, (_, i) => ({
    midi: center - i - 1,
    direction: "Descending" as const,
  }));
  const above = Array.from({ length: high - center }, (_, i) => ({
    midi: center + i + 1,
    direction: "Ascending" as const,
  }));
  const down = mode === modes[2] ? below.slice(0, 1) : below,
    up = mode === modes[2] ? above.slice(0, 1) : above;
  return [
    { midi: center, direction: "Starting note" as Direction },
    ...(upFirst ? [...up, ...down] : [...down, ...up]),
  ];
}
export function advance(
  s: Session,
  action: "continue" | "skip" | "turn" | "finish",
): Session {
  if (s.guidedRange) {
    const point = s.plan[s.cursor];
    const last = s.attempts.filter((a) => a.index === s.cursor).at(-1);
    const stop = () => ({
      ...s,
      status: s.attempts.length ? ("complete" as const) : ("partial" as const),
    });
    if (action === "finish") return stop();
    const reached =
      last?.earnedMs === undefined
        ? last?.result.quality === "matched"
        : last.earnedMs >= 2000;
    if (s.mode === modes[3]) {
      if (
        point.direction === "Starting note" &&
        (!reached || (last?.annotation.effort ?? 0) >= 4)
      )
        return stop();
      const stopDirection =
        action === "turn" ||
        last?.annotation.effort === 5 ||
        last?.annotation.tags.some((t) =>
          ["Discomfort", "Throat tension", "Jaw tension"].includes(t),
        );
      const target = quickTarget(s, !!stopDirection);
      return target
        ? { ...s, plan: [...s.plan, target], cursor: s.cursor + 1 }
        : stop();
    }
    const atLimit =
      action === "turn" ||
      action === "skip" ||
      !reached ||
      (last?.annotation.effort ?? 0) >= 4 ||
      last?.annotation.tags.some((t) =>
        ["Discomfort", "Throat tension", "Jaw tension"].includes(t),
      );
    if (atLimit && point.direction === "Starting note") return stop();
    const up = point.direction === "Ascending" || atLimit || point.midi === 36;
    if (
      (atLimit && point.direction === "Ascending") ||
      (up && s.plan[0].midi === 84 && point.direction !== "Ascending")
    )
      return stop();
    const midi = up
      ? (point.direction === "Ascending" ? point.midi : s.plan[0].midi) + 1
      : point.midi - 1;
    if (midi > 84) return stop();
    return {
      ...s,
      plan: [...s.plan, { midi, direction: up ? "Ascending" : "Descending" }],
      cursor: s.cursor + 1,
    };
  }
  if (action === "finish")
    return {
      ...s,
      status:
        !s.skips.length &&
        s.cursor === s.plan.length - 1 &&
        s.attempts.some((a) => a.index === s.cursor)
          ? "complete"
          : "partial",
    };
  let cursor = s.cursor + 1;
  const skip = new Set(s.skips);
  if (!s.attempts.some((a) => a.index === s.cursor)) skip.add(s.cursor);
  if (action === "turn") {
    const d = s.plan[s.cursor].direction;
    if (d === "Starting note")
      return { ...s, status: "partial", skips: [...skip] };
    while (cursor < s.plan.length && s.plan[cursor].direction === d)
      skip.add(cursor++);
  }
  return {
    ...s,
    cursor,
    skips: [...skip],
    status:
      cursor < s.plan.length ? "open" : skip.size ? "partial" : "complete",
  };
}
const prefix = "pitchroom.assessment.v1.";
// A session is a single atomic write. Legacy range checks keep their original key and semantics.
export function readAssessments(): Session[] {
  const result: Session[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix)) continue;
      try {
        const s = JSON.parse(localStorage.getItem(k) ?? "null");
        if (
          s?.v === 1 &&
          typeof s.id === "string" &&
          Number.isFinite(s.date) &&
          modes.includes(s.mode) &&
          s.config &&
          s.conditions &&
          s.detector &&
          Array.isArray(s.attempts) &&
          s.attempts.every(
            (a: Attempt) =>
              a?.result?.metrics &&
              a.annotation &&
              Array.isArray(a.annotation.tags) &&
              a.config &&
              a.input,
          ) &&
          Array.isArray(s.skips) &&
          Array.isArray(s.plan) &&
          s.plan.length &&
          Number.isInteger(s.cursor) &&
          s.cursor >= 0 &&
          (s.cursor < s.plan.length || s.status !== "open")
        )
          result.push(s);
      } catch {
        /* An unreadable record does not hide other assessments. */
      }
    }
  } catch {
    /* Storage may be disabled. */
  }
  return result.sort((a, b) => b.date - a.date);
}
export const saveAssessment = (s: Session) => save("assessment.v1." + s.id, s);
export function aliasFor(device: string): string | null {
  if (!device) return null;
  try {
    const aliases = JSON.parse(
      localStorage.getItem("pitchroom.assessment-inputs") ?? "{}",
    );
    if (typeof aliases[device] === "string") return aliases[device];
    const label = "Input " + crypto.randomUUID().slice(0, 8);
    localStorage.setItem(
      "pitchroom.assessment-inputs",
      JSON.stringify({ ...aliases, [device]: label }),
    );
    return label;
  } catch {
    return null;
  }
}
function traceDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("pitchroom-assessment-traces", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("traces");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function storeTrace(id: string, trace: Trace) {
  try {
    const db = await traceDB();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("traces", "readwrite");
        tx.objectStore("traces").put(trace, id);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}
export async function loadTrace(id: string): Promise<Trace | null> {
  try {
    const db = await traceDB();
    try {
      return await new Promise<Trace | null>((resolve, reject) => {
        const req = db.transaction("traces").objectStore("traces").get(id);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}
