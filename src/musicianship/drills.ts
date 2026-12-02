import { intervalName, pc } from "../theory/music";
import type { HarmonyEvent } from "../audio/harmony";
import type { Activity, ActivityKind, Assistance } from "./activity";
export const drills = [
  "Hear an interval",
  "Sing an interval",
  "Find a chord tone",
  "Hear a chord",
  "Hear a scale degree",
  "Sing a scale degree",
  "Hear a chord tone",
  "Follow a chord change",
  "Resolve to the tonic",
  "Sing an arpeggio",
  "Echo scale degrees",
] as const satisfies readonly ActivityKind[];
export type Drill = (typeof drills)[number];
export const levels = [
  "Direction",
  "Steps and leaps",
  "Interval names",
] as const;
export type Level = (typeof levels)[number];
function recentFirsts(rows: Activity[], kind: Drill, guidance: Assistance) {
  const condition = kind.startsWith("Hear") ? "Listening" : guidance;
  return rows
    .filter(
      (a) =>
        a.kind === kind &&
        a.assistance === condition &&
        a.tryNumber === 1 &&
        a.correct !== null,
    )
    .slice(0, 16);
}
export function suggestedLevel(
  rows: Activity[],
  kind: Drill,
  guidance: Assistance,
): Level {
  const recent = recentFirsts(rows, kind, guidance);
  const index = levels.findIndex((l) => l === recent[0]?.level);
  if (index < 0) return levels[0];
  const same = recent.filter((a) => a.level === levels[index]).slice(0, 8);
  const hits = same.filter((a) => a.correct).length;
  if (
    same[0]?.effort === "Too difficult" ||
    (same.length >= 5 && hits * 2 < same.length)
  )
    return levels[Math.max(0, index - 1)];
  if (
    same.length === 8 &&
    hits >= 7 &&
    new Set(same.map((a) => a.topic)).size >= 2 &&
    !same.some((a) => a.effort === "Too difficult")
  )
    return levels[Math.min(2, index + 1)];
  return levels[index];
}
export function nextQuestion(
  rows: Activity[],
  kind: Drill,
  guidance: Assistance,
  level: Level,
  low: number,
  high: number,
  random = Math.random,
) {
  const initial = question(kind, level, low, high, random);
  if (!initial || random() < 0.5) return initial;
  const errors = new Map<string, number>();
  for (const a of recentFirsts(rows, kind, guidance).filter(
    (a) => a.level === level,
  ))
    errors.set(a.topic, (errors.get(a.topic) ?? 0) + (a.correct ? -1 : 1));
  if (![...errors.values()].some((n) => n >= 2)) return initial;
  let candidate = initial;
  for (let i = 0; i < 6; i++) {
    if ((errors.get(candidate.topic) ?? 0) >= 2) return candidate;
    candidate = question(kind, level, low, high, random) ?? initial;
  }
  return initial;
}
export interface Question {
  phrase?: number[];
  prompt: string;
  topic: string;
  events: HarmonyEvent[];
  choices: string[];
  answer: string;
  target: number;
  start: number;
  vocal: boolean;
}
export function question(
  kind: Drill,
  level: Level,
  low: number,
  high: number,
  random = Math.random,
): Question | null {
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const vocal = !kind.startsWith("Hear");
  const sizes = (
    level === levels[2] ? [1, 2, 3, 4, 5, 7, 9, 12] : [2, 3, 4, 5, 7]
  ).filter((n) => !vocal || n <= high - low);
  const event = (pitches: number[], seconds = 0.85) => ({ pitches, seconds });
  const root = low + Math.floor((high - low) / 2);
  if (kind.endsWith("interval")) {
    if (!sizes.length) return null;
    const distance = pick(sizes),
      sign = random() < 0.5 ? -1 : 1,
      delta = distance * sign;
    const floor = vocal ? low + Math.max(0, -delta) : root - 3,
      ceiling = vocal ? high - Math.max(0, delta) : root + 3;
    const start = floor + Math.floor(random() * (ceiling - floor + 1)),
      target = start + delta;
    const direction = sign > 0 ? "Higher" : "Lower",
      name = intervalName(distance),
      topic = name + " " + (sign > 0 ? "up" : "down");
    const choices =
      level === levels[0]
        ? ["Higher", "Lower"]
        : level === levels[1]
          ? ["Step", "Leap"]
          : sizes.map(intervalName);
    return {
      vocal,
      start,
      target,
      topic,
      prompt: vocal
        ? "Sing a " +
          name +
          (sign > 0 ? " above" : " below") +
          " the starting note."
        : level === levels[0]
          ? "Did the second note move higher or lower?"
          : level === levels[1]
            ? "Did you hear a step or a leap?"
            : "Which interval did you hear?",
      events: vocal ? [event([start])] : [event([start]), event([target])],
      choices,
      answer:
        level === levels[0]
          ? direction
          : level === levels[1]
            ? distance <= 2
              ? "Step"
              : "Leap"
            : name,
    };
  }
  const minor = random() < 0.5;
  if (kind === "Hear a chord") {
    const seventh = level === levels[2] && random() < 0.4,
      quality = seventh ? "Dominant seventh" : minor ? "Minor" : "Major";
    return {
      vocal,
      start: root,
      target: root,
      topic: quality,
      prompt: "Which chord quality did you hear?",
      events: [
        event(
          seventh
            ? [root, root + 4, root + 7, root + 10]
            : [root, root + (minor ? 3 : 4), root + 7],
          1.4,
        ),
      ],
      choices:
        level === levels[2]
          ? ["Major", "Minor", "Dominant seventh"]
          : ["Major", "Minor"],
      answer: quality,
    };
  }
  if (kind === "Sing an arpeggio" || kind === "Echo scale degrees") {
    const arpeggio = kind === "Sing an arpeggio";
    const shapes = arpeggio
      ? [[0, minor ? 3 : 4, 7]]
      : level === levels[0]
        ? [
            [0, 2, 0],
            [2, 0, 2],
          ]
        : [
            [0, 2, 4, 2],
            [4, 2, 0],
            [0, 4, 7, 4],
          ];
    const fitting = shapes.filter((ns) => Math.max(...ns) <= high - low);
    if (!fitting.length) return null;
    const offsets = pick(fitting),
      start =
        low + Math.floor(random() * (high - low - Math.max(...offsets) + 1)),
      phrase = offsets.map((n) => start + n);
    const degrees = offsets
      .map((n) => [0, 2, 4, 5, 7, 9, 11].indexOf(n) + 1)
      .join("–");
    const topic = arpeggio
      ? (minor ? "Minor" : "Major") + " arpeggio"
      : "Degrees " + degrees;
    return {
      vocal,
      start,
      target: phrase[0],
      phrase,
      topic,
      prompt: arpeggio
        ? "Sing the chord as a rising root, third and fifth."
        : "Echo the scale-degree phrase from the tonic.",
      events: [
        event(arpeggio ? phrase : [start, start + 4, start + 7], 1.2),
        ...(!arpeggio ? phrase.map((n) => event([n], 0.65)) : []),
      ],
      choices: [],
      answer: topic,
    };
  }
  if (kind === "Resolve to the tonic") {
    const target = low + Math.floor(random() * (high - low + 1)),
      leading = target + (random() < 0.5 ? -1 : 2);
    return {
      vocal,
      start: leading,
      target,
      topic: leading < target ? "Leading tone to tonic" : "Second to tonic",
      prompt:
        "Hear the tonic chord and the unsettled note. Sing the home note to finish.",
      events: [event([target, target + 4, target + 7], 1.2), event([leading])],
      choices: [],
      answer: "Tonic",
    };
  }
  const chordTone = [
      "Find a chord tone",
      "Follow a chord change",
      "Hear a chord tone",
    ].includes(kind),
    scale = [0, 2, 4, 5, 7, 9, 11];
  const degrees = chordTone
    ? [0, minor ? 3 : 4, 7]
    : level === levels[2]
      ? scale
      : scale.slice(0, 5);
  const index = Math.floor(random() * degrees.length),
    offset = degrees[index];
  // Choose an in-range vocal target first, then place the reference below it.
  const target = low + Math.floor(random() * (high - low + 1)),
    start = target - offset;
  const label = chordTone
    ? ["root", "third", "fifth"][index]
    : "degree " + (index + 1);
  return {
    vocal,
    start,
    target,
    topic: label,
    prompt:
      kind === "Hear a chord tone"
        ? "Which chord tone sounds alone at the end?"
        : kind === "Follow a chord change"
          ? "Sing the " +
            label +
            " of the second chord in a comfortable octave."
          : chordTone
            ? "After the chord fades, sing its " +
              label +
              " in a comfortable octave."
            : vocal
              ? "Hear the tonic, then sing " + label + " of its major scale."
              : "After the tonic chord, which scale degree sounds alone?",
    events: chordTone
      ? [
          ...(kind === "Follow a chord change"
            ? [event([start - 5, start - 1, start + 2], 1.2)]
            : []),
          event([start, start + (minor ? 3 : 4), start + 7], 1.4),
          ...(kind === "Hear a chord tone" ? [event([target])] : []),
        ]
      : [
          event([start, start + 4, start + 7], 1),
          event([start]),
          ...(!vocal ? [event([target])] : []),
        ],
    choices: chordTone
      ? ["root", "third", "fifth"]
      : degrees.map((_, i) => "degree " + (i + 1)),
    answer: label,
  };
}
export function vocalAnswer(kind: Drill, target: number, midi: number) {
  const nearest = Math.round(midi);
  return {
    correct:
      kind === "Find a chord tone" || kind === "Follow a chord change"
        ? pc(nearest) === pc(target)
        : nearest === target,
    cents: Math.round((midi - nearest) * 100),
  };
}
