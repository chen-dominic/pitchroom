import pkg from "../../package.json";
import { note } from "../core/music";
import type { Settings } from "../core/store";
import type { RangeResult } from "../training/voice";
import { definitions, middle } from "./measure";
import { efforts, loadTrace, type Attempt, type Session } from "./session";

export type Entry = { s: Session; a: Attempt };
export const entries = (sessions: Session[]): Entry[] =>
  sessions.flatMap((s) => s.attempts.map((a) => ({ s, a })));
export const name = (m: number) => note(m).name;
export const names = (values: number[]) =>
  values.length ? values.map(name).join(", ") : "None documented";
export const fmt = (v: number | null | undefined, unit = "") =>
  v == null ? "—" : Number(v.toFixed(1)) + unit;
const unique = (ns: number[]) => Array.from(new Set(ns)).sort((a, b) => a - b);
export function conditionKey({ s, a }: Entry) {
  const c = s.conditions,
    i = a.input,
    k = a.config;
  return JSON.stringify([
    s.mode,
    !!s.guidedRange,
    a.searchMs !== undefined,
    a.earnedMs !== undefined,
    a.rangeMatch ?? null,
    s.glide,
    c.vowel,
    c.volume,
    c.other,
    c.output,
    c.distanceCm,
    a.direction,
    i.deviceAlias,
    i.sampleRateHz,
    i.echoCancellation,
    i.noiseSuppression,
    i.autoGainControl,
    a.earnedMs === undefined ? k.durationMs : s.config.durationMs,
    k.tuning,
    k.confidence,
    k.tolerance,
    s.detector.version,
    s.detector.detector,
  ]);
}
export const difficult = (a: Attempt) =>
  a.annotation.effort === 5 ||
  a.annotation.tags.some((t) =>
    ["Discomfort", "Throat tension", "Jaw tension"].includes(t),
  );
export function summary(rows: Entry[]) {
  const matched = rows.filter((r) => r.a.result.quality === "matched"),
    counts = new Map<string, number>(),
    repeatable: number[] = [];
  for (const row of matched) {
    const m = row.a.result.target.midi,
      k = m + "|" + conditionKey(row),
      count = (counts.get(k) ?? 0) + 1;
    counts.set(k, count);
    if (count === 2) repeatable.push(m);
  }
  const raw = rows.flatMap(({ a }) =>
    [a.result.rawLow, a.result.rawHigh].flatMap((e) => (e ? [e.midi] : [])),
  );
  return {
    count: rows.length,
    matched: matched.length,
    limited: rows.filter((r) => r.a.result.quality === "limited").length,
    insufficient: rows.filter((r) => r.a.result.quality === "insufficient")
      .length,
    rawLow: raw.length ? Math.min(...raw) : null,
    rawHigh: raw.length ? Math.max(...raw) : null,
    sustained: unique(rows.flatMap((r) => r.a.result.sustained)),
    repeatable: unique(repeatable),
    comfortable: unique(
      rows
        .filter(({ a }) =>
          a.earnedMs === undefined
            ? a.result.quality === "matched"
            : a.earnedMs >= 2000,
        )
        .filter(
          ({ a }) =>
            a.annotation.effort !== null &&
            a.annotation.effort <= 2 &&
            !difficult(a),
        )
        .map(({ a }) => a.result.target.midi),
    ),
    effortful: unique(
      rows
        .filter(
          ({ a }) => a.annotation.effort === 3 || a.annotation.effort === 4,
        )
        .map(({ a }) => a.result.target.midi),
    ),
    discomfort: unique(
      rows.filter(({ a }) => difficult(a)).map(({ a }) => a.result.target.midi),
    ),
    initialAbsCents: middle(
      rows.map(({ a }) =>
        a.result.metrics.initialCents === null
          ? null
          : Math.abs(a.result.metrics.initialCents),
      ),
    ),
    settledAbsCents: middle(
      rows.map(({ a }) =>
        a.result.metrics.settledCents === null
          ? null
          : Math.abs(a.result.metrics.settledCents),
      ),
    ),
    stableMs: middle(rows.map(({ a }) => a.result.metrics.longestStableMs)),
    coveragePct: middle(rows.map(({ a }) => a.result.metrics.coveragePct)),
    effort: middle(rows.map(({ a }) => a.annotation.effort)),
  };
}
export function compare(before: Session, after: Session) {
  const older = entries([before]),
    newer = entries([after]);
  const groups = new Map<string, Entry[]>();
  for (const row of newer) {
    const key = row.a.result.target.midi + "|" + conditionKey(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const delta = (a: number | null, b: number | null) =>
    a === null || b === null ? null : Math.round((b - a) * 10) / 10;
  const changes = [...groups.values()].flatMap((current) => {
    const first = current[0],
      midi = first.a.result.target.midi;
    const previous = older.filter(
      (r) =>
        r.a.result.target.midi === midi &&
        conditionKey(r) === conditionKey(first),
    );
    if (!previous.length) return [];
    const a = summary(previous),
      b = summary(current);
    return [
      {
        midi,
        direction: first.a.direction,
        vowel: after.conditions.vowel,
        beforeCount: a.count,
        afterCount: b.count,
        effortDelta: delta(a.effort, b.effort),
        initialAbsCentsDelta: delta(a.initialAbsCents, b.initialAbsCents),
        settledAbsCentsDelta: delta(a.settledAbsCents, b.settledAbsCents),
        stableMsDelta: delta(a.stableMs, b.stableMs),
        coveragePointsDelta: delta(a.coveragePct, b.coveragePct),
        matchedBefore: a.matched,
        matchedAfter: b.matched,
      },
    ];
  });
  return {
    before: before.id,
    after: after.id,
    beforeDate: before.date,
    afterDate: after.date,
    changes,
  };
}
export const periods = [
  "Latest assessment",
  "Last seven days",
  "Last thirty days",
  "Selected assessments",
  "All assessments",
] as const;
export function selectSessions(
  sessions: Session[],
  period: string,
  ids: string[],
  now = Date.now(),
) {
  const sorted = [...sessions].sort((a, b) => b.date - a.date);
  if (period === periods[0]) return sorted.slice(0, 1);
  if (period === periods[3]) return sorted.filter((s) => ids.includes(s.id));
  if (period === periods[4]) return sorted;
  return sorted.filter(
    (s) =>
      s.date >= now - (period === periods[1] ? 7 : 30) * 86400000 &&
      s.date <= now,
  );
}
export const coachPrompt =
  "Review my Vocal Assessment Report and comparable earlier assessments. Which notes are comfortable and repeatable? Describe my strengths and weaknesses, separating pitch matching from possible coordination difficulties. Explore inconsistencies in my self-reported transitions and ask what I felt. Explain which observations are reliable or uncertain. Suggest a comfortable daily routine, song ranges and transpositions, and specific follow-up assessments to fill evidence gaps. Prioritize sustainable singing. Avoid diagnosing voice type, physiological register, vocal health or technique from pitch data alone.";
export function buildReport(
  sessions: Session[],
  history: Session[],
  context: string,
  legacy: RangeResult | null,
) {
  const rows = entries(sessions),
    stats = summary(rows);
  const comparisons = sessions.flatMap((s) => {
    for (const prev of [...history]
      .filter((p) => p.date < s.date)
      .sort((a, b) => b.date - a.date)) {
      const comparison = compare(prev, s);
      if (comparison.changes.length) return [comparison];
    }
    return [];
  });
  const conditions = Array.from(
    new Set(
      rows.map(({ a, s }) =>
        [
          s.conditions.vowel,
          s.conditions.volume,
          s.conditions.other,
          a.direction,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
  ).map((label) => {
    const group = rows.filter(
      ({ a, s }) =>
        [
          s.conditions.vowel,
          s.conditions.volume,
          s.conditions.other,
          a.direction,
        ]
          .filter(Boolean)
          .join(" · ") === label,
    );
    return { label, summary: summary(group) };
  });
  return { sessions, stats, conditions, comparisons, context, legacy };
}
type Report = ReturnType<typeof buildReport>;
export const comparisonText = (c: ReturnType<typeof compare>) =>
  c.changes.map(
    (x) =>
      name(x.midi) +
      " · " +
      x.direction +
      " · " +
      x.beforeCount +
      " → " +
      x.afterCount +
      " takes · effort Δ " +
      fmt(x.effortDelta) +
      " · initial absolute error Δ " +
      fmt(x.initialAbsCentsDelta, "¢") +
      " · settled absolute error Δ " +
      fmt(x.settledAbsCentsDelta, "¢") +
      " · stable hold Δ " +
      fmt(x.stableMsDelta, " ms") +
      " · coverage Δ " +
      fmt(x.coveragePointsDelta, " pp") +
      " · matched " +
      x.matchedBefore +
      " → " +
      x.matchedAfter,
  );
export const limits =
  "Only the listed notes were evidenced. Room noise, octave substitutions and speaker leakage can affect the detector. Timing begins at the first reliable pitch. Effort, coordination, vowel and volume are user descriptions or instructions. Missing measurements are unavailable. Few attempts and unknown recording conditions limit comparisons.";
export const rawText = (s: ReturnType<typeof summary>) =>
  s.rawLow === null || s.rawHigh === null
    ? "Unavailable"
    : name(s.rawLow) + " – " + name(s.rawHigh);
export function markdown(r: Report, detailed: boolean) {
  const { stats: s } = r,
    rows = entries(r.sessions),
    date = (n: number) => new Date(n).toISOString();
  const lines = [
    "# Vocal Assessment Report",
    "",
    ...r.sessions.map(
      (k) =>
        "- " +
        date(k.date) +
        " · " +
        k.mode +
        " · " +
        k.status +
        " · " +
        k.attempts.length +
        " takes",
    ),
    "",
    "## Range evidence",
    "Raw detected extremes (unvalidated): " + rawText(s),
    "Sustained notes: " + names(s.sustained),
    "Repeatable targets: " + names(s.repeatable),
    "Self-reported comfortable, matched targets: " + names(s.comfortable),
    "Moderate or significant effort (attempted targets): " + names(s.effortful),
    "Excessive effort or reported discomfort/tension: " + names(s.discomfort),
    "",
    "## Accuracy and control",
    ...(rows.some(({ a }) => a.rangeMatch === "nearest-note")
      ? [
          "For nearest-note range checks, the timer credits the full displayed target note (half a semitone either side). Detailed accuracy uses the recorded cents tolerance.",
        ]
      : []),
    ...(rows.some(({ a }) => a.earnedMs !== undefined)
      ? [
          "Guided range checks accumulate time on pitch across pauses. Per-take acoustic metrics and recordings cover up to the final 30 seconds from first contact with the target. Continuous holds are measured separately.",
        ]
      : []),
    ...(rows.some(({ a }) => a.searchMs != null && a.earnedMs === undefined)
      ? [
          "Guided range holds measure the confirmed two seconds. Time spent finding the note is excluded from accuracy and coverage.",
        ]
      : []),
    s.limited +
      " takes had reliable pitch without a sustained match. " +
      s.insufficient +
      " had insufficient reliable pitch.",
    s.matched +
      " of " +
      s.count +
      " takes matched a sustained target. Median absolute initial error " +
      fmt(s.initialAbsCents, "¢") +
      ", settled error " +
      fmt(s.settledAbsCents, "¢") +
      ", longest steady hold " +
      fmt(s.stableMs, " ms") +
      ", coverage " +
      fmt(s.coveragePct, "%") +
      ".",
    "",
    "## Vowel, volume and direction",
    ...r.conditions.map(
      ({ label, summary: b }) =>
        "- " +
        label +
        " · " +
        b.count +
        " takes · effort " +
        fmt(b.effort) +
        "/5 · initial / settled " +
        fmt(b.initialAbsCents, "¢") +
        " / " +
        fmt(b.settledAbsCents, "¢") +
        " · hold " +
        fmt(b.stableMs, " ms") +
        " · sustained notes " +
        names(b.sustained),
    ),
    "These groups describe the sampled notes. Differences in pitches or equipment can affect group medians.",
    "",
    "## Previous comparable assessments",
    ...(r.comparisons.length
      ? r.comparisons.flatMap((c) => [
          date(c.beforeDate) + " → " + date(c.afterDate),
          ...comparisonText(c).map((t) => "- " + t),
        ])
      : [
          "No earlier takes matched the target, protocol, direction and recorded conditions.",
        ]),
    "",
    "## Singer observations",
  ];
  const reported = rows
    .filter(
      ({ a }) =>
        a.annotation.coordination ||
        a.annotation.tags.length ||
        a.annotation.effort ||
        a.annotation.text,
    )
    .sort((x, y) => y.a.date - x.a.date);
  if (!reported.length) lines.push("No per-take self-reports recorded.");
  if (!detailed && reported.length > 8)
    lines.push(
      "Eight most recent annotations shown. The detailed report includes all " +
        reported.length +
        ".",
    );
  const visible = new Set(
    (detailed ? reported : reported.slice(0, 8)).map((r) => r.a.id),
  );
  for (const k of r.sessions) {
    if (k.journal) lines.push("- " + date(k.date) + " · " + k.journal);
    for (const a of k.attempts) {
      if (!visible.has(a.id)) continue;
      const ann = a.annotation;
      const text = [
        ann.effort ? efforts[ann.effort - 1] : "",
        ann.coordination,
        ...ann.tags,
        ann.text,
      ]
        .filter(Boolean)
        .join(" · ");
      if (text)
        lines.push(
          "- " +
            a.result.target.name +
            " (" +
            k.conditions.vowel +
            ", " +
            a.direction +
            ", " +
            date(a.date) +
            "): " +
            text,
        );
    }
  }
  if (r.context) lines.push("Singer-provided context: " + r.context);
  if (r.legacy)
    lines.push(
      "",
      "## Earlier range check",
      date(r.legacy.date) +
        " · Recorded steady notes: " +
        names(unique(r.legacy.readings.map((x) => x.midi))) +
        ". Singer-confirmed comfortable notes: " +
        names(
          unique(
            r.legacy.readings.filter((x) => x.comfortable).map((x) => x.midi),
          ),
        ) +
        ". Per-frame evidence and effort ratings unavailable.",
    );
  if (detailed) {
    lines.push(
      "",
      "## Per-take measurements",
      "| Target | Direction | Quality | Signed / absolute ¢ | Initial / settled ¢ | Voiced / hold ms | In tune % voiced / expected | Spread / drift ¢ | Reliable / rejected | Recording |",
      "|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const { a } of rows) {
      const m = a.result.metrics;
      lines.push(
        "| " +
          [
            a.result.target.name,
            a.direction,
            a.result.quality,
            fmt(m.signedCents) + " / " + fmt(m.absoluteCents),
            fmt(m.initialCents) + " / " + fmt(m.settledCents),
            fmt(m.voicedMs) + " / " + fmt(m.longestStableMs),
            fmt(m.withinVoicedPct) + " / " + fmt(m.withinWindowPct),
            fmt(m.spreadCents) + " / " + fmt(m.driftCents),
            m.reliableFrames + " / " + m.unreliableFrames,
            a.recordingId ?? "—",
          ].join(" | ") +
          " |",
      );
    }
    for (const k of r.sessions) {
      lines.push(
        "",
        k.mode + " · " + date(k.date),
        "Protocol targets: " +
          k.plan.map((p) => name(p.midi)).join(", ") +
          ". Skipped positions (1-based): " +
          (k.skips.map((i) => i + 1).join(", ") || "none") +
          ".",
        "Conditions: " +
          JSON.stringify(k.conditions) +
          ". Detector: " +
          JSON.stringify(k.detector) +
          ".",
      );
      for (const a of k.attempts)
        lines.push(
          "- " +
            a.result.target.name +
            " · " +
            a.id +
            " · config " +
            JSON.stringify(a.config) +
            " · input " +
            JSON.stringify(a.input) +
            " · target " +
            fmt(a.result.target.hz, " Hz") +
            " · median " +
            fmt(a.result.metrics.medianHz, " Hz") +
            " / MIDI " +
            fmt(a.result.metrics.medianMidi) +
            " · enter / stable " +
            fmt(a.result.metrics.enterMs, " ms") +
            " / " +
            fmt(a.result.metrics.stableMs, " ms") +
            " · confidence " +
            fmt(a.result.metrics.medianConfidence) +
            " · gaps / jumps " +
            a.result.metrics.interruptions +
            " / " +
            a.result.metrics.jumps +
            " · raw extreme flags " +
            ([
              ...new Set([
                ...(a.result.rawLow?.flags ?? []),
                ...(a.result.rawHigh?.flags ?? []),
              ]),
            ].join(", ") || "none observed"),
        );
    }
  }
  lines.push("", "## Interpretation limits", limits);
  return lines.join("\n");
}
export async function jsonReport(r: Report, prefs: Settings, traces: boolean) {
  const sessions = await Promise.all(
    r.sessions.map(async (s) => ({
      ...s,
      attempts: await Promise.all(
        s.attempts.map(async (a) => ({
          ...a,
          registerMarkers: null,
          ...(traces
            ? { trace: a.hasTrace ? await loadTrace(a.id) : null }
            : {}),
        })),
      ),
    })),
  );
  return {
    schemaVersion: "pitchroom.vocal-assessment/1",
    appVersion: pkg.version,
    exportedAt: new Date().toISOString(),
    timestamps: "Unix milliseconds unless ISO labelled",
    preferences: {
      low: prefs.low,
      high: prefs.high,
      tuningHz: prefs.tuning,
      toleranceCents: prefs.tolerance,
      confidence: prefs.confidence,
    },
    measurementDefinitions: definitions,
    summary: r.stats,
    conditionSummaries: r.conditions,
    comparisons: r.comparisons,
    context: r.context,
    legacyRange: r.legacy,
    sessions,
    limitations: limits,
  };
}
