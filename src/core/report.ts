import { note, type PracticeSession } from "./music";
import { signed, type HoldTake } from "./holds";
import type { Settings } from "./store";

import type { SongResult } from "../songs/scoring";

function average(values: number[]) {
  return values.length
    ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)
    : "—";
}

export function coachingReport(
  rows: PracticeSession[],
  takes: HoldTake[],
  s: Settings,
  now = new Date(),
  songs: SongResult[] = [],
) {
  const rounds = [...rows].sort((a, b) => a.date - b.date);
  const day = 86400000,
    end = now.getTime();
  const lines = [
    "# Pitchroom singing practice report",
    "",
    "Exported " + now.toISOString() + ". Dates below use UTC.",
    "Current setup: " +
      note(s.low).name +
      "–" +
      note(s.high).name +
      " targets, A4 = " +
      s.tuning +
      " Hz, ±" +
      s.tolerance +
      " cents, " +
      s.hold +
      " s exercise hold.",
    "",
    "## Coaching request",
    "",
    "What do the measurements suggest about my first-note accuracy, ear matching and sustained pitch? Compare like exercises and targets across dates. Cite the number of attempts behind each observation. Suggest one short drill for my next session and one measurable goal for the next week.",
    "",
    "## Reading the data",
    "",
    "One semitone is 100 cents. Positive pitch error is sharp. Negative is flat. The log covers completed rounds and continuous voiced holds. Silence, abandoned rounds and unreliable frames are excluded. Guided rounds include visual feedback. Blind first attempts are by ear. Each round keeps its first result and latest completed correction.",
    "A hold uses three continuous seconds of accepted pitch estimates. Start is the median signed error over the first 250 ms of detected voice. Drift is the final 250 ms median minus the starting median. Spread is the 90th minus 10th percentile of pitch in cents and can include intentional vibrato. In-tune % is the fraction of accepted frames inside that take’s tolerance.",
    "These pitch measurements describe the sampled exercises. Timbre, voice type, vocal health, breath support and full usable range cannot be determined from this report.",
    "",
    "## Practice over time",
    "",
    "| Window | Mode | Completed | First in tune | Mean absolute first error (¢) | Corrected in tune / corrected rounds |",
    "|---|---|---:|---:|---:|---:|",
  ];
  for (const [label, low, high] of [
    ["Previous 7 days", end - 14 * day, end - 7 * day],
    ["Last 7 days", end - 7 * day, end],
    ["All history", -Infinity, end],
  ] as const) {
    for (const mode of ["Practice", "Ear training"] as const) {
      const group = rounds.filter(
          (r) => r.mode === mode && r.date > low && r.date <= high,
        ),
        retries = group.filter((r) => r.corrected);
      lines.push(
        "| " +
          [
            label,
            mode,
            group.length,
            group.filter((r) => r.first.correct).length,
            average(group.map((r) => Math.abs(r.first.cents))),
            retries.filter((r) => r.corrected?.correct).length +
              " / " +
              retries.length,
          ].join(" | ") +
          " |",
      );
    }
  }
  lines.push(
    "",
    "## Completed rounds (" + rounds.length + ")",
    "",
    "| UTC | Session | Mode | Target | First detected | First error (¢) | First in tune | Latest corrected error (¢) | Correction in tune | A4 Hz / ±cents / hold s |",
    "|---|---|---|---|---|---:|---|---:|---|---|",
  );
  for (const r of rounds) {
    const context = r.conditions;
    lines.push(
      "| " +
        [
          new Date(r.date).toISOString(),
          r.group || r.id,
          r.mode,
          note(r.target).name,
          note(r.first.midi).name,
          r.first.cents.toFixed(1),
          r.first.correct ? "yes" : "no",
          r.corrected?.cents.toFixed(1) ?? "—",
          r.corrected ? (r.corrected.correct ? "yes" : "no") : "—",
          context
            ? [context.tuning, context.tolerance, context.hold].join(" / ")
            : "unrecorded",
        ].join(" | ") +
        " |",
    );
  }
  lines.push(
    "",
    "## Sustained notes (" + takes.length + ")",
    "",
    "| UTC | Target | Start | End drift | Spread (¢) | Median bias | Mean absolute error (¢) | In tune (%) | A4 Hz | ±cents | Confidence gate | Seconds | Frames |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const t of [...takes].sort((a, b) => a.date - b.date)) {
    lines.push(
      "| " +
        [
          new Date(t.date).toISOString(),
          note(t.target).name,
          signed(t.onset),
          signed(t.drift),
          t.spread.toFixed(1),
          signed(t.bias),
          t.absoluteError.toFixed(1),
          t.inTune.toFixed(1),
          t.tuning,
          t.tolerance,
          t.confidence,
          (t.durationMs / 1000).toFixed(2),
          t.frames,
        ].join(" | ") +
        " |",
    );
  }
  if (songs.length) {
    lines.push(
      "",
      "## Song sing-throughs",
      "",
      "Score is the percentage of scheduled pitched time sung within tolerance. Missing voice earns zero credit. Rests are excluded. Repeated attacks and syllables guide playback; the score measures timed pitch.",
    );
    for (const r of songs) {
      lines.push(
        "",
        new Date(r.date).toISOString() + " · " + r.title + " · " + r.section,
        "Shift " +
          r.shift +
          " semitones · A4 " +
          r.tuning +
          " Hz · ±" +
          r.tolerance +
          " cents · Score " +
          r.score +
          "% · Voiced coverage " +
          r.coverage +
          "%",
        r.notes
          .map((n) => n.name + " (" + n.seconds + " s): " + n.score + "%")
          .join(", "),
      );
    }
  }
  return lines.join("\n") + "\n";
}
