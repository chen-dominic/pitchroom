import { save } from "../core/store";
export const activities = [
  "Lesson",
  "Hear an interval",
  "Sing an interval",
  "Find a chord tone",
  "Hear a chord",
  "Hear a scale degree",
  "Sing a scale degree",
  "Arrangement",
  "Sing and play",
  "Hear a chord tone",
  "Follow a chord change",
  "Resolve to the tonic",
  "Sing an arpeggio",
  "Echo scale degrees",
] as const;
export type ActivityKind = (typeof activities)[number];
export type Assistance =
  | "Listening"
  | "By ear"
  | "Guided"
  | "Exploration"
  | "Full guidance"
  | "Reference only"
  | "Musical context"
  | "Blind attempt";
export interface Activity {
  v: 1;
  id: string;
  date: number;
  kind: ActivityKind;
  topic: string;
  assistance: Assistance;
  correct: boolean | null;
  round: string;
  tryNumber: number;
  detail: string;
  cents: number | null;
  phrase?: {
    target: number[];
    heard: number[];
    exactPct: number;
    relativePct: number | null;
  };
  conditions?: {
    tuning: number;
    clarity: number;
    tolerance: number;
    low: number;
    high: number;
  };
  position?: number;
  level?: string;
  selfEvaluation?: string | null;
  effort?: string | null;
  target: number | null;
  heard: number | null;
  confidence: string | null;
  sessionId: string | null;
  clip: string | null;
}
const prefix = "musicianship.v1.",
  memory = new Map<string, Activity>();
export function validActivity(a: unknown): a is Activity {
  if (!a || typeof a !== "object") return false;
  const v = a as Activity;
  if (
    v.position !== undefined &&
    (!Number.isFinite(v.position) || v.position < 0)
  )
    return false;
  if (
    v.conditions !== undefined &&
    (!v.conditions ||
      ![
        v.conditions.tuning,
        v.conditions.clarity,
        v.conditions.tolerance,
        v.conditions.low,
        v.conditions.high,
      ].every(Number.isFinite))
  )
    return false;
  const phrase = v.phrase;
  const notes = (x: unknown) =>
    Array.isArray(x) && x.length <= 96 && x.every(Number.isFinite);
  if (
    phrase !== undefined &&
    (!phrase ||
      !notes(phrase.target) ||
      !notes(phrase.heard) ||
      !Number.isFinite(phrase.exactPct) ||
      (phrase.relativePct !== null && !Number.isFinite(phrase.relativePct)))
  )
    return false;
  if (
    [v.level, v.selfEvaluation, v.effort].some(
      (x) => x != null && typeof x !== "string",
    )
  )
    return false;
  return (
    v.v === 1 &&
    activities.includes(v.kind) &&
    typeof v.id === "string" &&
    Number.isFinite(v.date) &&
    typeof v.topic === "string" &&
    typeof v.detail === "string" &&
    typeof v.round === "string" &&
    Number.isInteger(v.tryNumber) &&
    v.tryNumber >= 1 &&
    [
      "Listening",
      "By ear",
      "Guided",
      "Exploration",
      "Full guidance",
      "Reference only",
      "Musical context",
      "Blind attempt",
    ].includes(v.assistance) &&
    (v.correct === null || typeof v.correct === "boolean") &&
    [v.cents, v.target, v.heard].every(
      (x) => x === null || Number.isFinite(x),
    ) &&
    [v.confidence, v.sessionId, v.clip].every(
      (x) => x === null || typeof x === "string",
    )
  );
}
export function readActivity() {
  const rows = new Map(memory);
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith("pitchroom." + prefix),
    )) {
      try {
        const a: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        if (validActivity(a)) rows.set(a.id, a);
      } catch {
        /* One bad entry does not hide older takes. */
      }
    }
  } catch {
    /* Keep this visit's results when storage is unavailable. */
  }
  return [...rows.values()].sort((a, b) => b.date - a.date);
}
export function recordActivity(
  fields: Pick<
    Activity,
    "kind" | "topic" | "assistance" | "correct" | "detail"
  > &
    Partial<Omit<Activity, "v" | "date" | "id">>,
) {
  const id = crypto.randomUUID();
  const a: Activity = {
    v: 1,
    id,
    date: Date.now(),
    round: id,
    tryNumber: 1,
    cents: null,
    target: null,
    heard: null,
    confidence: null,
    sessionId: null,
    clip: null,
    ...fields,
  };
  const saved = save(prefix + id, a);
  if (!saved) memory.set(id, a);
  return saved;
}
export function skillGroups(rows: Activity[]) {
  const groups = new Map<
    string,
    { skill: string; count: number; hits: number; recent: boolean[] }
  >();
  for (const a of rows) {
    if (a.correct === null) continue;
    const skill = [
      a.kind,
      a.topic,
      a.assistance,
      ...(a.level ? [a.level] : []),
      a.tryNumber === 1 ? "first try" : "retry",
    ].join(" · ");
    const g = groups.get(skill) ?? { skill, count: 0, hits: 0, recent: [] };
    g.count++;
    g.hits += Number(a.correct);
    if (g.recent.length < 5) g.recent.push(a.correct);
    groups.set(skill, g);
  }
  return [...groups.values()];
}
export function practiceFocus(rows: Activity[], since: number) {
  const lastVoice = rows.find((a) => a.date >= since && a.effort);
  if (lastVoice?.effort === "Too difficult")
    return {
      focus: "Listening only",
      reason:
        "Your last rated singing round felt too difficult. These listening exercises let you train your ear while your voice rests.",
    } as const;
  const recent = rows.filter(
    (a) =>
      a.date >= since &&
      a.tryNumber === 1 &&
      a.correct !== null &&
      a.kind !== "Lesson",
  );
  const groups = new Map<string, Activity[]>();
  for (const a of recent) {
    const key = [a.kind, a.assistance, a.level ?? "unspecified"].join("|");
    const group = groups.get(key) ?? [];
    if (group.length < 12) group.push(a);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const misses = group.filter((a) => a.correct === false);
    if (
      group.length < 5 ||
      misses.length < 3 ||
      misses.length < group.length / 2
    )
      continue;
    const a = group[0],
      focus = a.kind.includes("interval")
        ? "Relative pitch"
        : a.kind.startsWith("Hear")
          ? "Listening only"
          : "Harmony";
    return {
      focus,
      reason:
        misses.length +
        " of your last " +
        group.length +
        " first attempts in " +
        a.kind.toLowerCase() +
        " needed a correction under " +
        a.assistance.toLowerCase() +
        " conditions.",
    } as const;
  }
  return null;
}
export const coachQuestion =
  "Use the sample sizes, assistance levels and assessment conditions to identify my strengths and difficulties. Compare first attempts with retries. Distinguish matching absolute pitches from hearing intervals, and assess how I relate notes to chords and scale degrees. Does my melody evidence support a consistent transposition, an octave change, or individual missed notes? Suggest one specific exercise, a song placement, my next theory lesson, and the next assessment that would improve your interpretation. Explain uncertainty and avoid physiological conclusions.";
