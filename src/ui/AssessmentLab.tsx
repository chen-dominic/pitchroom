import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChartNoAxesCombined,
  FileText,
  History,
  Music2,
} from "lucide-react";
import type { StudioAudio } from "../audio/input";
import { note } from "../core/music";
import type { Settings } from "../core/store";
import { rules } from "../assessment/measure";
import {
  modes,
  planNotes,
  readAssessments,
  saveAssessment,
  vowels,
  type Mode,
  type Session,
} from "../assessment/session";
import { RangeStart } from "./RangeStart";
import { entries, summary, names } from "../assessment/report";
import { readRange } from "../training/voice";
import { AssessmentTake } from "./AssessmentTake";
import { VocalProfile, labelSession } from "./VocalProfile";
import { AssessmentExport } from "./AssessmentExport";

function Setup({
  mode,
  s,
  audio,
  create,
}: {
  mode: Mode;
  s: Settings;
  audio: StudioAudio;
  create: (v: Session) => void;
}) {
  const [low, setLow] = useState(s.low),
    [high, setHigh] = useState(s.high),
    [center, setCenter] = useState(Math.round((s.high + s.low) / 2)),
    [ascending, up] = useState(false),
    [vowel, setVowel] = useState("Oo"),
    [volume, setVolume] = useState("Normal comfortable"),
    [other, describe] = useState(""),
    [output, setOutput] = useState("Unspecified"),
    [distance, setDistance] = useState(""),
    [record, setRecord] = useState(s.saveAudio),
    [trace, setTrace] = useState(false),
    [glide, setGlide] = useState(false),
    [error, notify] = useState("");
  const options = Array.from({ length: 49 }, (_, i) => i + 36),
    valid = low <= center && center <= high;
  const pick = (label: string, value: number, change: (n: number) => void) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      >
        {options.map((n) => (
          <option key={n} value={n}>
            {note(n, s.tuning, s.flats).name}
          </option>
        ))}
      </select>
    </label>
  );
  const plan = valid ? planNotes(low, center, high, ascending, mode) : [];
  function start() {
    audio.stopReference();
    create({
      v: 1,
      id: crypto.randomUUID(),
      date: Date.now(),
      mode,
      plan,
      cursor: 0,
      status: "open",
      skips: [],
      attempts: [],
      journal: "",
      conditions: {
        vowel,
        volume,
        other: volume === "Other" ? other : "",
        output,
        distanceCm: distance ? Number(distance) : null,
      },
      config: {
        durationMs: 3000,
        tuning: s.tuning,
        tolerance: s.tolerance,
        confidence: s.confidence,
      },
      detector: { ...rules },
      saveAudio: record,
      saveTrace: trace,
      glide,
    });
  }
  useEffect(() => () => audio.stopReference(), [audio]);
  return (
    <section className="panel stats lab-panel">
      <h2>{mode}</h2>
      <p>
        {mode === modes[1]
          ? "Hold each target for three seconds. After each take, rate the effort and add anything you noticed."
          : "Sample a comfortable starting note and its nearest neighbour on either side. Listen back and rate how each felt."}
      </p>
      <details>
        <summary>Customize this exercise</summary>
        <div className="lab-fields">
          {pick("Starting note", center, setCenter)}
          {pick("Lower limit", low, setLow)}
          {pick("Upper limit", high, setHigh)}
        </div>
        <button
          className="soft"
          onClick={() =>
            void audio
              .play(note(center, s.tuning).frequency, s.volume)
              .catch(() => notify("Reference playback unavailable."))
          }
        >
          Hear starting note
        </button>
        {!valid && (
          <p role="alert">
            Choose a starting note between the lower and upper limits.
          </p>
        )}
        <div className="lab-fields">
          <label>
            Explore first
            <select
              value={ascending ? "up" : "down"}
              onChange={(e) => up(e.target.value === "up")}
            >
              <option value="down">Lower notes</option>
              <option value="up">Higher notes</option>
            </select>
          </label>
          <label>
            Sing on
            <select value={vowel} onChange={(e) => setVowel(e.target.value)}>
              {vowels.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Singing volume
            <select value={volume} onChange={(e) => setVolume(e.target.value)}>
              {["Normal comfortable", "Quiet", "Other"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        {volume === "Other" && (
          <label>
            Describe the condition
            <input
              value={other}
              maxLength={100}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
        )}
        <details>
          <summary>Recording and reference options</summary>
          <div className="lab-fields">
            <label>
              Listening through
              <select
                value={output}
                onChange={(e) => setOutput(e.target.value)}
              >
                {["Unspecified", "Headphones", "Speakers"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Microphone distance (cm)
              <input
                type="number"
                min="1"
                max="500"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
              />
            </label>
          </div>
          {(
            [
              [record, setRecord, "Save microphone recordings"],
              [trace, setTrace, "Save detailed pitch traces"],
              [glide, setGlide, "Glide into adjacent reference notes"],
            ] as const
          ).map(([val, set, label]) => {
            return (
              <label key={label} className="lab-check">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => set(e.target.checked)}
                />
                {label}
              </label>
            );
          })}
        </details>
      </details>
      <p>
        {plan.length} planned {plan.length === 1 ? "note" : "notes"} · 3 seconds
        per take. Rest between notes. Finish whenever you have enough evidence.
      </p>
      <button
        className="primary"
        disabled={
          !valid ||
          (!!distance && !(Number(distance) >= 1 && Number(distance) <= 500))
        }
        onClick={start}
      >
        Begin assessment
      </button>
      {error && <p role="status">{error}</p>}
    </section>
  );
}
export function AssessmentLab({
  audio,
  s,
  apply,
  transitions,
  startView = "hub",
}: {
  audio: StudioAudio;
  s: Settings;
  apply: (v: Partial<Settings>) => void;
  transitions: ReactNode;
  startView?: string;
}) {
  const [sessions, setSessions] = useState(readAssessments),
    cache = useRef(sessions),
    [view, viewAs] = useState(startView),
    [mode, choose] = useState<Mode>(modes[0]),
    [current, pick] = useState(""),
    [warning, warn] = useState(false);
  const session = sessions.find((x) => x.id === current),
    legacy = readRange();
  const remember = (v: Session) => {
    const next = [v, ...cache.current.filter((x) => x.id !== v.id)].sort(
      (a, b) => b.date - a.date,
    );
    const saved = saveAssessment(v);
    cache.current = next;
    setSessions(next);
    warn(!saved);
  };
  function change(id: string, fn: (s: Session) => Session) {
    const old = cache.current.find((x) => x.id === id);
    if (old) remember(fn(old));
  }
  const open = (id: string, screen: string) => {
    pick(id);
    viewAs(screen);
  };
  const setup = (m: Mode) => {
    choose(m);
    viewAs("setup");
  };
  const profile =
    view === "profile" || (view === "take" && session?.status !== "open");
  const legacyNotes = legacy
    ? [
        ...new Set(
          legacy.readings.filter((r) => r.comfortable).map((r) => r.midi),
        ),
      ].sort((a, b) => a - b)
    : [];
  const cards = [
    {
      title: modes[1],
      sub: "Pair three-second holds with your own effort and coordination notes.",
      Icon: Music2,
      action: () => setup(modes[1]),
    },
    {
      title: modes[2],
      sub: "Make a short snapshot around one comfortable note.",
      Icon: Activity,
      action: () => setup(modes[2]),
    },
    {
      title: "Falsetto & transitions",
      sub: "Practice gentle glides and listen back to your coordination changes.",
      Icon: ChartNoAxesCombined,
      action: () => viewAs("transitions"),
    },
  ];
  return (
    <div className="lab">
      {view !== "hub" && (
        <button className="text-button lab-back" onClick={() => viewAs("hub")}>
          ← Back to assessments
        </button>
      )}
      {warning && (
        <p role="alert" className="alert">
          Browser storage is unavailable. Export these results before leaving
          the lab.
        </p>
      )}
      {view === "hub" ? (
        <>
          {sessions.some((x) => x.status === "open") && (
            <section className="panel stats lab-panel">
              <h2>Continue an assessment</h2>
              {sessions
                .filter((x) => x.status === "open")
                .map((x) => (
                  <div className="lab-row" key={x.id}>
                    <span>{labelSession(x)}</span>
                    <button className="soft" onClick={() => open(x.id, "take")}>
                      Resume
                    </button>
                  </div>
                ))}
            </section>
          )}
          <div className="range-options">
            <section className="panel stats lab-panel">
              <h2>Find my singing range</h2>
              <p>
                Start with a hum. We’ll play one note at a time, first lower and
                then higher. Tell us when a note starts to feel difficult.
              </p>
              <button className="primary" onClick={() => viewAs("range")}>
                Find my range
              </button>
            </section>
            <section className="panel stats lab-panel">
              <h2>Quick range test</h2>
              <p>
                Jump four semitones at a time. When a note takes effort, we’ll
                test between it and your last easy note to narrow down the edge.
              </p>
              <button className="soft" onClick={() => viewAs("quick")}>
                Start quick test
              </button>
            </section>
          </div>
          <details className="panel stats lab-panel">
            <summary>More exercises</summary>
            <div className="lab-library">
              {cards.map(({ title, sub, Icon, action }) => (
                <button key={title} onClick={action}>
                  <Icon size={25} />
                  <b>{title}</b>
                  <span>{sub}</span>
                  <ArrowUpRight className="lab-arrow" size={17} />
                </button>
              ))}
            </div>
          </details>
          <h2 className="lab-heading">Your results</h2>
          <div className="report-actions">
            {(
              [
                [BookOpen, "Vocal profile", "profile"],
                [History, "Assessment history", "history"],
                [FileText, "Coaching export", "export"],
              ] as const
            ).map(([Icon, title, v]) => {
              return (
                <button className="soft" key={v} onClick={() => open("", v)}>
                  <Icon size={16} />
                  {title}
                </button>
              );
            })}
          </div>
        </>
      ) : view === "range" || view === "quick" ? (
        <RangeStart
          quick={view === "quick"}
          audio={audio}
          settings={s}
          create={(v) => {
            remember(v);
            open(v.id, "take");
          }}
        />
      ) : view === "take" &&
        session?.guidedRange &&
        session.status !== "open" ? (
        <RangeResult
          flats={s.flats}
          session={session}
          details={() => open(session.id, "profile")}
        />
      ) : view === "setup" ? (
        <Setup
          mode={mode}
          s={s}
          audio={audio}
          create={(v) => {
            remember(v);
            open(v.id, "take");
          }}
        />
      ) : view === "take" && session?.status === "open" ? (
        <AssessmentTake
          key={session.id}
          session={session}
          audio={audio}
          settings={s}
          back={() => viewAs("hub")}
          edit={(fn) => change(session.id, fn)}
        />
      ) : profile ? (
        <>
          <VocalProfile
            sessions={sessions}
            initial={current}
            onExport={(id) => open(id || "all", "export")}
            audio={audio}
            settings={s}
            change={change}
            apply={apply}
          />
        </>
      ) : view === "export" ? (
        <AssessmentExport sessions={sessions} settings={s} initial={current} />
      ) : view === "transitions" ? (
        transitions
      ) : (
        <section className="panel stats lab-panel">
          <h2>Assessment history</h2>
          {!sessions.length && !legacy && (
            <p>Your first completed take will appear here.</p>
          )}
          {sessions.map((x) => (
            <div className="lab-row" key={x.id}>
              <div>
                <strong>{x.mode}</strong>
                <small>
                  {new Date(x.date).toLocaleString()} ·{" "}
                  {x.status === "open" ? "In progress" : x.status} ·{" "}
                  {x.attempts.length} takes
                </small>
              </div>
              <button className="soft" onClick={() => open(x.id, "profile")}>
                View profile
              </button>
            </div>
          ))}
          {legacy && (
            <details>
              <summary>
                Earlier range check ·{" "}
                {new Date(legacy.date).toLocaleDateString()}
              </summary>
              <p>
                Steady notes heard ·{" "}
                {names(
                  [...new Set(legacy.readings.map((r) => r.midi))].sort(
                    (a, b) => a - b,
                  ),
                )}
              </p>
              <p>Singer-confirmed comfortable notes · {names(legacyNotes)}</p>
              <p>
                This earlier check saved note names and comfort confirmations.
              </p>
              {legacyNotes.length >= 2 && (
                <button
                  className="soft"
                  onClick={() =>
                    apply({ low: legacyNotes[0], high: legacyNotes.at(-1)! })
                  }
                >
                  Use these practice limits
                </button>
              )}
            </details>
          )}
        </section>
      )}
    </div>
  );
}

function RangeResult({
  session,
  flats,
  details,
}: {
  session: Session;
  flats: boolean;
  details: () => void;
}) {
  const result = summary(entries([session]));
  const label = (m: number) => note(m, session.config.tuning, flats).name;
  const comfortable = result.comfortable;
  return (
    <section className="panel stats lab-panel">
      <h2>Your comfortable notes today</h2>
      {comfortable.length ? (
        <>
          <h3>
            {comfortable.length === 1
              ? label(comfortable[0])
              : label(comfortable[0]) + " to " + label(comfortable.at(-1)!)}
          </h3>
          <p>
            You held {comfortable.map(label).join(", ")} and marked{" "}
            {comfortable.length === 1 ? "it" : "them"} easy.
          </p>
        </>
      ) : (
        <p>
          {session.attempts.length
            ? "No held note was marked easy in this check."
            : "You finished before recording a note."}
        </p>
      )}
      {session.mode === modes[3] && (
        <p>
          This estimate covers the notes you tried. Notes between jumps are
          untested.
        </p>
      )}
      {result.effortful.length > 0 && (
        <p>
          Notes you marked as taking effort ·{" "}
          {result.effortful.map(label).join(", ")}
        </p>
      )}
      <button className="soft" onClick={details}>
        View full assessment
      </button>
    </section>
  );
}
