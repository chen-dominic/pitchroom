import { useState } from "react";
import type { StudioAudio } from "../audio/input";
import type { Settings } from "../core/store";
import {
  compare,
  comparisonText,
  entries,
  fmt,
  name,
  names,
  rawText,
  summary,
  type Entry,
} from "../assessment/report";
import { middle } from "../assessment/measure";
import { coordinations, vowels, type Session } from "../assessment/session";
import { TakePlayback } from "./TakePlayback";
import { Annotate, Measurements } from "./AssessmentTake";

export const labelSession = (s: Session) =>
  new Date(s.date).toLocaleString() +
  " · " +
  s.mode +
  " · " +
  s.attempts.length +
  " takes";
const lenses = [
  "Evidence",
  "Perceived effort",
  "Initial accuracy",
  "Settled accuracy",
  "Pitch spread",
  "Stable hold",
  "Repeatability",
  "Coverage",
  "Attempts",
];
function noteValue(
  lens: string,
  rows: Entry[],
  midi: number,
  extent: ReturnType<typeof summary>,
) {
  const targets = rows.filter((r) => r.a.result.target.midi === midi);
  const raw = rows.some(({ a }) =>
    [a.result.rawLow, a.result.rawHigh].some(
      (e) => e && Math.round(e.midi) === midi,
    ),
  );
  const held = rows.some(({ a }) => a.result.sustained.includes(midi)),
    stats = summary(targets);
  if (lens === "Evidence") {
    const label = [
      stats.discomfort.length ? "Discomfort" : null,
      stats.effortful.length ? "Effort" : null,
      stats.comfortable.length ? "Comfortable" : null,
      stats.repeatable.length ? "Repeatable" : null,
      held ? "Sustained" : null,
      extent.rawLow !== null && Math.round(extent.rawLow) === midi
        ? "Raw low"
        : null,
      extent.rawHigh !== null && Math.round(extent.rawHigh) === midi
        ? "Raw high"
        : null,
      raw && !held && !targets.length ? "Raw estimate" : null,
      rows.some(({ a }) =>
        [a.result.rawLow, a.result.rawHigh].some(
          (e) => e && Math.round(e.midi) === midi && e.flags.length,
        ),
      )
        ? "Flagged"
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return label || (targets.length ? "Unconfirmed" : "Untested");
  }
  if (!targets.length) return "—";
  switch (lens) {
    case "Perceived effort":
      return fmt(stats.effort, "/5");
    case "Initial accuracy":
      return fmt(stats.initialAbsCents, "¢");
    case "Settled accuracy":
      return fmt(stats.settledAbsCents, "¢");
    case "Pitch spread":
      return fmt(
        middle(targets.map((r) => r.a.result.metrics.spreadCents)),
        "¢",
      );
    case "Stable hold":
      return fmt(stats.stableMs, " ms");
    case "Repeatability":
      return stats.repeatable.length ? "Repeated" : stats.matched + " matched";
    case "Coverage":
      return fmt(stats.coveragePct, "%");
    default:
      return String(targets.length);
  }
}
export function RangeEvidence({ rows }: { rows: Entry[] }) {
  const b = summary(rows);
  return (
    <dl className="lab-summary">
      {[
        ["Raw detected extremes", rawText(b)],
        ["Sustained notes", names(b.sustained)],
        ["Repeatable targets", names(b.repeatable)],
        ["Felt comfortable", names(b.comfortable)],
        ["Moderate or significant effort", names(b.effortful)],
        ["Excessive effort or tension", names(b.discomfort)],
      ].map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function VocalProfile({
  sessions,
  initial,
  onExport,
  audio,
  settings,
  change,
  apply,
}: {
  sessions: Session[];
  initial: string;
  onExport: (sessionId: string) => void;
  audio: StudioAudio;
  settings: Settings;
  change: (id: string, update: (s: Session) => Session) => void;
  apply: (v: Partial<Settings>) => void;
}) {
  const [selected, setSelected] = useState(initial),
    [midi, select] = useState<number | null>(null),
    [lens, view] = useState(lenses[0]),
    [filters, setFilters] = useState<Record<string, string>>({}),
    [prior, setPrior] = useState(""),
    [updated, notify] = useState(false);
  const session = sessions.find((x) => x.id === selected);
  const rows = entries(session ? [session] : sessions).filter(({ s, a }) =>
    [
      ["Vowel", s.conditions.vowel],
      ["Volume", s.conditions.volume],
      ["Direction", a.direction],
      ["Coordination", a.annotation.coordination],
      ["Reliability", a.result.quality],
    ].every(([k, v]) => !filters[k] || v === filters[k]),
  );
  const stats = summary(rows);
  const observed = rows.flatMap(({ a }) => [
    a.result.target.midi,
    ...a.result.sustained,
    ...[a.result.rawLow, a.result.rawHigh].flatMap((e) =>
      e ? [Math.round(e.midi)] : [],
    ),
  ]);
  const planned = (session ? [session] : sessions).flatMap((s) =>
    s.plan.map((p) => p.midi),
  );
  const low = Math.min(...observed, ...planned, settings.low),
    high = Math.max(...observed, ...planned, settings.high);
  const selectedRows = rows.filter(
    ({ a }) =>
      a.result.target.midi === midi ||
      a.result.sustained.includes(midi!) ||
      [a.result.rawLow, a.result.rawHigh].some(
        (e) => e && Math.round(e.midi) === midi,
      ),
  );
  const before = sessions.find((x) => x.id === prior),
    comparison = session && before ? compare(before, session) : null;
  return (
    <>
      <section className="panel stats lab-panel">
        <h2>Vocal profile</h2>
        <label>
          Assessment
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setPrior("");
              notify(false);
            }}
          >
            <option value="">All assessments</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {labelSession(s)}
              </option>
            ))}
          </select>
        </label>
        {session && (
          <p>
            {session.status === "open"
              ? "In progress"
              : session.status === "partial"
                ? "Finished early or with skips"
                : "Completed"}{" "}
            · {session.skips.length} skipped · {session.conditions.vowel} ·{" "}
            {session.conditions.volume}
          </p>
        )}
        <RangeEvidence rows={rows} />
        <p>
          A raw extreme can come from a single frame. Select its pitch below to
          inspect the take. Comfortable notes require a sustained target and
          your own effort rating.
        </p>
        {session && stats.comfortable.length >= 2 && (
          <button
            className="soft"
            onClick={() => {
              apply({
                low: stats.comfortable[0],
                high: stats.comfortable.at(-1)!,
              });
              notify(true);
            }}
          >
            {updated
              ? "Practice limits updated"
              : "Use comfortable endpoints as practice limits"}
          </button>
        )}
        {session && (
          <details>
            <summary>Session journal</summary>
            <label>
              How did this session feel?
              <textarea
                maxLength={3000}
                value={session.journal}
                onChange={(e) => {
                  const journal = e.target.value;
                  change(session.id, (s) => ({ ...s, journal }));
                }}
              />
            </label>
          </details>
        )}
      </section>
      <section className="panel stats lab-panel">
        <h2>Explore note by note</h2>
        <p>Choose a view, then select a pitch to see the evidence behind it.</p>
        <label>
          Map view
          <select value={lens} onChange={(e) => view(e.target.value)}>
            {lenses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <details>
          <summary>
            Filter attempts
            {Object.values(filters).some(Boolean) ? " · active" : ""}
          </summary>
          <div className="lab-fields">
            {Object.entries({
              Vowel: vowels,
              Volume: ["Quiet", "Normal comfortable", "Other"],
              Direction: ["Starting note", "Ascending", "Descending"],
              Coordination: coordinations,
              Reliability: ["matched", "limited", "insufficient"],
            }).map(([k, options]) => (
              <label key={k}>
                {k}
                <select
                  value={filters[k] ?? ""}
                  onChange={(e) =>
                    setFilters({ ...filters, [k]: e.target.value })
                  }
                >
                  <option value="">Any</option>
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </details>
        <div className="lab-axis" aria-label="Musical pitch axis">
          {Array.from({ length: high - low + 1 }, (_, i) => {
            const n = i + low,
              v = noteValue(lens, rows, n, stats);
            const scale =
              lens === "Perceived effort"
                ? 5
                : lens === "Coverage"
                  ? 100
                  : null;
            return (
              <button
                key={n}
                className={
                  (v === "Untested" || v === "—" ? "empty " : "") +
                  ([1, 3, 6, 8, 10].includes(n % 12) ? "accidental" : "")
                }
                aria-pressed={midi === n}
                onClick={() => select(n)}
              >
                <b>{name(n)}</b>
                <small>{v}</small>
                {scale && v !== "—" && (
                  <span className="lab-meter" aria-hidden="true">
                    <i
                      style={{
                        width:
                          Math.min(100, (parseFloat(v) / scale) * 100) + "%",
                      }}
                    />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {midi !== null && (
          <div className="lab-drill">
            <h3>
              {name(midi)} · {selectedRows.length} contributing{" "}
              {selectedRows.length === 1 ? "take" : "takes"}
            </h3>
            {!selectedRows.length && (
              <p>No take documents this pitch under the current filters.</p>
            )}
            {selectedRows.map(({ a, s }) => (
              <details key={a.id}>
                <summary>
                  {new Date(a.date).toLocaleString()} · target{" "}
                  {a.result.target.name} · {a.result.quality}
                </summary>
                <p>
                  {s.conditions.vowel} · {s.conditions.volume} · {a.direction} ·
                  median {fmt(a.result.metrics.medianMidi)} MIDI
                </p>
                <Measurements a={a} />
                {(a.recordingId || s.saveAudio) && (
                  <TakePlayback
                    audio={audio}
                    volume={settings.volume}
                    id={a.recordingId}
                  />
                )}
                <Annotate
                  value={a.annotation}
                  onChange={(annotation) =>
                    change(s.id, (prev) => ({
                      ...prev,
                      attempts: prev.attempts.map((x) =>
                        x.id === a.id ? { ...x, annotation } : x,
                      ),
                    }))
                  }
                />
              </details>
            ))}
          </div>
        )}
      </section>
      {session && sessions.some((p) => p.date < session.date) && (
        <section className="panel stats lab-panel">
          <h2>Compare assessments</h2>
          <label>
            Earlier assessment
            <select value={prior} onChange={(e) => setPrior(e.target.value)}>
              <option value="">Choose an earlier session</option>
              {sessions
                .filter((s) => s.date < session.date)
                .map((s) => (
                  <option value={s.id} key={s.id}>
                    {labelSession(s)}
                  </option>
                ))}
            </select>
          </label>
          {comparison &&
            (comparison.changes.length ? (
              <>
                <p>
                  Later minus earlier. Only shared targets with matching
                  protocol and recorded conditions appear.
                </p>
                {comparisonText(comparison).map((x) => (
                  <p key={x}>{x}</p>
                ))}
              </>
            ) : (
              <p>
                The targets, directions or recording conditions differ. There
                are no comparable takes.
              </p>
            ))}
        </section>
      )}
      <button className="soft" onClick={() => onExport(selected)}>
        Export coaching report
      </button>
    </>
  );
}
