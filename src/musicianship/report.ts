import { entries, summary } from "../assessment/report";
import type { Session } from "../assessment/session";
import type { Settings } from "../core/store";
import { note } from "../core/music";
import type { Attempt } from "../training/session";
import type { SongResult } from "../songs/scoring";
import { coachQuestion, skillGroups, type Activity } from "./activity";

export interface MusicFilter {
  since: number;
  period: string;
  kind: string;
  session: string;
}
export function selectActivity(all: Activity[], f: MusicFilter) {
  return all.filter(
    (a) =>
      a.date >= f.since &&
      (f.kind === "All exercises" || a.kind === f.kind) &&
      (f.session === "All sessions" || f.session === a.sessionId),
  );
}
export function musicReport(
  all: Activity[],
  f: MusicFilter,
  s: Settings,
  assessments: Session[],
  attempts: Attempt[],
  songs: SongResult[],
  now = new Date(),
) {
  const rows = selectActivity(all, f);
  const includeMelody = f.kind === "All exercises";
  const recall = attempts
    .filter(
      (a) =>
        includeMelody &&
        a.date >= f.since &&
        a.skill === "melody" &&
        a.recall &&
        (f.session === "All sessions" || a.sessionId === f.session),
    )
    .map((a) => ({
      date: a.date,
      assistance: a.guided ? "guided" : "blind",
      absolute: a.recall!.absolute,
      relative: a.recall!.relative,
      comparison: a.recall!.comparison ?? null,
    }));
  const timed = songs
    .filter(
      (r) => includeMelody && r.date >= f.since && f.session === "All sessions",
    )
    .map((r) => ({
      date: r.date,
      title: r.title,
      section: r.section,
      score: r.score,
      coverage: r.coverage,
      version: r.scoringVersion ?? "strict-v1",
      comparison: r.melodyComparison ?? null,
    }));
  const evidence = assessments
    .filter((a) => f.session === "All sessions" && a.date >= f.since)
    .map((s) => ({
      date: s.date,
      mode: s.mode,
      conditions: s.conditions,
      notes: entries([s]).map((e) => ({
        target: e.a.result.target.midi,
        direction: e.a.direction,
        effort: e.a.annotation.effort,
        device: e.a.input.deviceAlias,
        quality: e.a.result.quality,
        evidence: summary([e]),
      })),
    }));
  return {
    schema: "pitchroom-musicianship-v1",
    exported: now.toISOString(),
    filters: f,
    configuredRange: [s.low, s.high],
    tuning: s.tuning,
    definitions: {
      correct:
        "Single-note singing uses nearest-note identity. Requested chord tones allow octave equivalents. Phrase checks require all notes within the recorded cents tolerance. Recognition uses the selected answer.",
      cents:
        "Signed deviation from the nearest sung semitone. An accurately tuned wrong note can have zero cents of deviation.",
      uncertainty:
        "Unobserved skills are unknown. Detector octave jumps can mimic octave switches. Compare the same task, assistance, and settings.",
      melody:
        "melody-alignment-v1 compares segmented notes with flexible timing. The timed song score measures voiced time within tolerance.",
    },
    sampleSize: rows.length,
    groups: skillGroups(rows),
    activity: rows,
    assessments: evidence,
    melody: { recall, timed },
    coachingPrompt: coachQuestion,
  };
}
export function musicMarkdown(report: ReturnType<typeof musicReport>) {
  const r = report,
    ns = (m: number[]) => m.map((n) => note(n).name).join("–");
  const lines = [
    "# Pitchroom musicianship report",
    "",
    r.exported,
    "",
    r.filters.period + " · " + r.filters.kind + " · " + r.filters.session,
    "Configured range " + ns(r.configuredRange) + " · A4 " + r.tuning + " Hz",
    "",
    r.sampleSize + " saved musicianship observations.",
  ];
  for (const g of r.groups)
    lines.push("- " + g.skill + " · " + g.hits + "/" + g.count + " correct");
  if (r.activity.length) {
    lines.push("", "## Recent practice", "");
    for (const a of r.activity.slice(0, 15))
      lines.push(
        "- " +
          new Date(a.date).toISOString().slice(0, 10) +
          " · " +
          a.topic +
          " · " +
          a.detail +
          (a.confidence ? " · confidence " + a.confidence : "") +
          (a.effort ? " · effort " + a.effort : ""),
      );
  }
  for (const a of r.assessments.slice(0, 4))
    lines.push(
      "",
      "Assessment " +
        new Date(a.date).toISOString().slice(0, 10) +
        " · " +
        a.mode +
        " · " +
        a.conditions.vowel +
        " · " +
        a.conditions.volume +
        " · " +
        a.notes.length +
        " observations. Comfortable observations: " +
        (a.notes
          .filter((n) => n.evidence.comfortable.length)
          .map((n) => note(n.target).name)
          .join(", ") || "none documented") +
        ".",
    );
  for (const a of r.melody.recall.slice(0, 4))
    lines.push(
      "",
      "Melodic recall · " +
        a.assistance +
        " · exact " +
        a.absolute +
        "% · relative intervals " +
        (a.relative === null ? "unknown" : a.relative + "%") +
        " · estimated offset " +
        (a.comparison?.offset ?? "unknown") +
        ".",
    );
  for (const a of r.melody.timed.slice(0, 4))
    lines.push(
      "",
      "Timed song · " +
        a.title +
        " · " +
        a.score +
        "% in tune · " +
        a.coverage +
        "% coverage · octave switches " +
        (a.comparison?.octaveSwitches ?? "unknown") +
        ".",
    );
  lines.push("", r.definitions.uncertainty, "", r.coachingPrompt);
  return lines.join("\n") + "\n";
}
