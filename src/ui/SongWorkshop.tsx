import { useEffect, useMemo, useState } from "react";
import { readLibrary } from "../songs/storage";
import { readAssessments } from "../assessment/session";
import { conditionKey, entries, summary } from "../assessment/report";
import { arrangements } from "../musicianship/arrangements";
import { recordActivity } from "../musicianship/activity";
import { note } from "../core/music";
import { parseSheet } from "../ukulele/sheet";
import { pitchClass, pitchName, roots, symbol } from "../theory/music";
import { SongPlayer } from "./SongPlayer";
import type { SongResult } from "../songs/scoring";
import { useTransport, Choice, type StudioProps } from "./MusicTools";
import type { Tuning } from "../ukulele/instrument";
import { timeline, shiftLabel } from "../songs/song";
export function SongWorkshop({
  audio,
  s,
  initial,
  onResult,
  sessionId,
}: {
  sessionId?: string;
  initial?: string;
  onResult: (r: SongResult) => void;
} & StudioProps) {
  const [library] = useState(readLibrary),
    [id, select] = useState(initial ?? library[0]?.id),
    [sessions] = useState(readAssessments),
    [group, choose] = useState(""),
    [sheet, edit] = useState(""),
    [tonic, key] = useState("Unknown"),
    [quality, mode] = useState("major"),
    [maxCapo, capo] = useState(5),
    [tuning, tune] = useState<Tuning>("High G"),
    [practice, open] = useState<number | null>(null),
    [message, msg] = useState("");
  const player = useTransport({ audio, s }),
    { stop } = player;
  useEffect(() => {
    stop();
    msg("");
  }, [id, group, sheet, maxCapo, tuning, tonic, quality, stop]);
  const song = library.find((e) => e.id === id)?.song;
  const groups = useMemo(() => {
    const sets = new Map<string, ReturnType<typeof entries>>();
    for (const row of entries(sessions)) {
      const k = row.s.id + conditionKey(row);
      sets.set(k, [...(sets.get(k) ?? []), row]);
    }
    return sets;
  }, [sessions]);
  const selected = groups.get(group),
    evidence = useMemo(() => (selected ? summary(selected) : null), [selected]);
  const parsed = useMemo(() => {
    try {
      return {
        chords: sheet.trim()
          ? parseSheet(sheet).changes.map((c) => c.chord)
          : [],
        error: "",
      };
    } catch (e) {
      return { chords: [], error: (e as Error).message };
    }
  }, [sheet]);
  const data = useMemo(
    () =>
      song
        ? arrangements(
            song,
            s.low,
            s.high,
            evidence,
            parsed.chords,
            maxCapo,
            tuning,
          )
        : null,
    [song, s.low, s.high, evidence, parsed, maxCapo, tuning],
  );
  const label = (m: number) => note(m, s.tuning, s.flats).name;
  if (!song || !data)
    return <p>Add a snippet to the song library to explore its range.</p>;
  if (practice !== null)
    return (
      <SongPlayer
        song={song}
        audio={audio}
        s={s}
        onResult={onResult}
        initialShift={practice}
        back={() => open(null)}
      />
    );
  const d = data.distribution;
  const options = [
    { title: "Original", a: data.original },
    { title: "Best estimated vocal fit", a: data.best },
    { title: "Easiest ukulele shapes", a: data.easy },
    { title: "Original key, lower octave", a: data.lower },
  ];
  return (
    <div className="music-stack">
      <section className="panel music-panel">
        <h2>Song Workshop</h2>
        <p>
          Compare placements for a phrase from your song library. The pitch
          distribution covers the selected snippet.
        </p>
        <label>
          Song snippet
          <select
            value={id}
            onChange={(e) => {
              select(e.target.value);
              edit("");
              key("Unknown");
            }}
          >
            {library.map((e) => (
              <option key={e.id} value={e.id}>
                {e.song.title} · {e.song.section}
              </option>
            ))}
          </select>
        </label>
        <p>
          <b>
            {label(d.low)}–{label(d.high)}
          </b>{" "}
          · {d.high - d.low} semitones · central 80% from {label(d.central[0])}{" "}
          to {label(d.central[1])} · median {label(d.median)}
        </p>
        <div className="distribution" aria-label="Melody duration by pitch">
          {d.pitches.map((b) => (
            <div
              key={b.pitch}
              title={label(b.pitch) + " · " + b.seconds + " seconds"}
            >
              <small>{b.seconds.toFixed(1)}s</small>
              <i
                style={{
                  height:
                    10 +
                    (52 * b.seconds) /
                      Math.max(...d.pitches.map((p) => p.seconds)) +
                    "px",
                }}
              />
              <b>{label(b.pitch)}</b>
            </div>
          ))}
        </div>
        <small>
          {d.leaps} jumps of a fifth or larger · longest low note{" "}
          {d.pitches[0].longest}s · longest high note{" "}
          {d.pitches.at(-1)!.longest}s
        </small>
        <label>
          Vocal evidence
          <select value={group} onChange={(e) => choose(e.target.value)}>
            <option value="">
              Configured range only · {label(s.low)}–{label(s.high)}
            </option>
            {[...groups].map(([k, rows], i) => {
              const { s: session, a } = rows[0];
              return (
                <option key={k} value={k}>
                  {new Date(session.date).toLocaleDateString()} ·{" "}
                  {session.conditions.vowel} · {session.conditions.volume} ·{" "}
                  {a.direction} · {a.input.deviceAlias ?? "unknown device"} ·
                  group {i + 1} ({rows.length} takes)
                </option>
              );
            })}
          </select>
        </label>
        {evidence && (
          <p>
            {(
              [
                "comfortable",
                "repeatable",
                "sustained",
                "effortful",
                "discomfort",
              ] as const
            )
              .map(
                (k) =>
                  k +
                  " · " +
                  (evidence[k].map(label).join(", ") || "none observed"),
              )
              .join(" / ")}
          </p>
        )}
        <details>
          <summary>Accompaniment and capo options</summary>
          <p>
            Enter the chords that go with this particular snippet. Leave the
            original key unknown if you are unsure.
          </p>
          <label>
            Original chord progression
            <input
              value={sheet}
              placeholder="C Am F G"
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <div className="music-fields">
            <Choice
              label="Original key"
              value={tonic}
              options={["Unknown", ...roots]}
              onChange={key}
            />
            {tonic !== "Unknown" && (
              <Choice
                label="Key quality"
                value={quality}
                options={["major", "minor"]}
                onChange={mode}
              />
            )}
            <Choice
              label="Ukulele tuning"
              value={tuning}
              options={["High G", "Low G"]}
              onChange={tune}
            />
            <label>
              Highest capo fret
              <select value={maxCapo} onChange={(e) => capo(+e.target.value)}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          {parsed.error && <p role="alert">{parsed.error}</p>}
        </details>
      </section>
      {!data.fullFit && (
        <p>
          This melody spans {d.high - d.low} semitones. Your configured range
          spans {s.high - s.low}. Changing key preserves that distance.
        </p>
      )}
      {!data.best && (
        <p>
          Every candidate includes a discomfort observation. No routine practice
          placement is recommended from this evidence.
        </p>
      )}
      <div className="music-grid">
        {options.map(
          ({ title, a }) =>
            a && (
              <section key={title} className="panel music-panel">
                <h3>{title}</h3>
                <b>
                  {label(d.low + a.offset)}–{label(d.high + a.offset)}
                </b>
                <p>
                  {a.within}% of sung duration in your configured range.
                  <br />
                  Accompaniment {shiftLabel(a.shift)} semitones · vocal octave{" "}
                  {shiftLabel(a.octaves)}
                  <br />
                  Sounding key ·{" "}
                  {tonic === "Unknown"
                    ? "Unknown"
                    : pitchName(pitchClass(tonic) + a.shift, true) +
                      " " +
                      quality}
                </p>
                {a.forms && (
                  <p>
                    Capo {a.forms.capo} ·{" "}
                    {a.forms.forms.slice(0, 12).map(symbol).join("  ")}
                    {!Number.isFinite(a.forms.cost)
                      ? " · some shapes unavailable"
                      : ""}
                  </p>
                )}
                {a.avoid.length > 0 && (
                  <p>
                    Discomfort reported on {a.avoid.map(label).join(", ")}.
                    Avoid this placement for routine practice.
                  </p>
                )}
                <details>
                  <summary>Why this placement?</summary>
                  <p>
                    {title === "Easiest ukulele shapes"
                      ? "Prioritizes reachable chord shapes, then vocal fit."
                      : title === "Best estimated vocal fit"
                        ? "Minimizes time and distance outside your range, then accounts for effort and missing comfort evidence."
                        : "Keeps the original key for comparison."}{" "}
                    All notes move together. Effortful notes ·{" "}
                    {a.effort.map(label).join(", ") || "none documented"}.
                    Without confirmed comfort ·{" "}
                    {a.unknown.map(label).join(", ") || "none"}. Notes with
                    conflicting reports retain the more cautious rating.
                  </p>
                </details>
                <div className="music-chips">
                  <button
                    className="soft"
                    onClick={() =>
                      void player.play(
                        timeline(song, a.offset, s.tuning).map((x) => ({
                          pitches: x.pitch ? [x.pitch.midi] : [],
                          seconds: x.duration,
                        })),
                      )
                    }
                  >
                    Hear melody
                  </button>
                  <button
                    className="soft"
                    onClick={() => {
                      stop();
                      open(a.offset);
                    }}
                  >
                    Practice here
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      const ok = recordActivity({
                        kind: "Arrangement",
                        sessionId: sessionId ?? null,
                        topic: song.title + " · " + song.section,
                        assistance: "Exploration",
                        correct: null,
                        detail:
                          title +
                          " · key shift " +
                          a.shift +
                          " · vocal octaves " +
                          a.octaves +
                          " · " +
                          a.within +
                          "% within range" +
                          (a.forms
                            ? " · capo " +
                              a.forms.capo +
                              " · " +
                              a.forms.forms.map(symbol).join(" ")
                            : ""),
                      });
                      msg(
                        ok
                          ? "Saved placement to Progress."
                          : "Placement saved for this visit only.",
                      );
                    }}
                  >
                    Save placement
                  </button>
                </div>
              </section>
            ),
        )}
      </div>
      {player.start !== null && (
        <button className="soft" onClick={stop}>
          Stop melody
        </button>
      )}
      <p role="status">{message || player.error}</p>
    </div>
  );
}
