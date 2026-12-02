import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, AudioLines, Ear } from "lucide-react";
import type { StudioAudio } from "../audio/input";
import { frequency, note, type PracticeSession } from "../core/music";
import type { Settings } from "../core/store";
import type { SongResult } from "../songs/scoring";
import {
  advance,
  createSession,
  focuses,
  practiceSettings,
  plannedSkills,
  recommend,
  skills,
  type Attempt,
  type Focus,
  type TrainingSession,
} from "../training/session";
import { ResponseDrill } from "./ResponseDrill";
import { readActivity } from "../musicianship/activity";
import { MusicDrill } from "./MusicDrill";
import { Learn } from "./Musicianship";
import { UkuleleStudio } from "./UkuleleStudio";
import { SongWorkshop } from "./SongWorkshop";
import type { Drill } from "../musicianship/drills";
const musicDrills: Partial<Record<keyof typeof skills, Drill>> = {
  intervalListen: "Hear an interval",
  intervalSing: "Sing an interval",
  chordTone: "Find a chord tone",
  chordListen: "Hear a chord",
  degreeListen: "Hear a scale degree",
};
import { Exercise } from "./Exercise";
import { Songs } from "./Songs";
import { TakePlayback } from "./TakePlayback";
const duration = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

export function Training({
  audio,
  s,
  rows,
  sessions,
  attempts,
  onSession,
  onAttempt,
  record,
  recordSong,
}: {
  audio: StudioAudio;
  s: Settings;
  rows: PracticeSession[];
  sessions: TrainingSession[];
  attempts: Attempt[];
  onSession: (v: TrainingSession) => void;
  onAttempt: (a: Attempt) => void;
  record: (r: PracticeSession) => void;
  recordSong: (r: SongResult) => void;
}) {
  const advice = useMemo(
    () =>
      recommend(
        rows,
        sessions,
        attempts,
        Date.now(),
        undefined,
        readActivity(),
      ),
    [rows, sessions, attempts],
  );
  const [focus, setFocus] = useState<Focus>(advice.focus),
    [minutes, length] = useState(20),
    [wider, approve] = useState(false);
  const [session, show] = useState<TrainingSession | null>(
    () => sessions.find((s) => !s.finished) ?? null,
  );
  const [lesson, setLesson] = useState(0);
  const current = useRef(session),
    lastTick = useRef<number | null>(null);
  const [playing, play] = useState(false),
    [repeat, reset] = useState(0),
    [solo, choose] = useState<"melody" | "attack" | "coord" | null>(null);
  const commit = useCallback(
    (change: (v: TrainingSession) => TrainingSession) => {
      let v = current.current;
      if (!v) return;
      if (lastTick.current !== null && !v.finished) {
        const now = performance.now(),
          seconds = Math.max(0, (now - lastTick.current) / 1000);
        lastTick.current = now;
        v = {
          ...v,
          blocks: v.blocks.map((b, i) =>
            i === v!.cursor ? { ...b, elapsed: b.elapsed + seconds } : b,
          ),
        };
      }
      const next = change(v);
      current.current = next;
      show(next);
      onSession(next);
    },
    [onSession],
  );
  const pause = useCallback(() => {
    if (lastTick.current !== null) commit((v) => v);
    lastTick.current = null;
    play(false);
    audio.stopReference();
  }, [commit, audio]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", pause);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", pause);
      pause();
    };
  }, [pause]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => commit((v) => v), 1000);
    return () => clearInterval(timer);
  }, [playing, commit]);
  const block = session?.blocks[session.cursor];
  const settings = useMemo(
    () =>
      practiceSettings(s, !!block?.easy, session?.focus === "Quiet practice"),
    [s, block?.easy, session?.focus],
  );
  function start() {
    const v = createSession(focus, minutes, advice.easy);
    v.melodyLevel = wider ? 2 : 1;
    current.current = v;
    show(v);
    onSession(v);
    lastTick.current = performance.now();
    play(true);
  }
  function leave() {
    pause();
    current.current = null;
    setFocus(advice.focus);
    approve(false);
    show(null);
    choose(null);
  }
  function move(skip: boolean) {
    commit((v) => advance(v, skip));
    reset((n) => n + 1);
    if (current.current?.finished) {
      lastTick.current = null;
      play(false);
    }
  }
  const summary = useCallback(
    (text: string) =>
      commit((v) => ({
        ...v,
        blocks: v.blocks.map((b, i) =>
          i === v.cursor ? { ...b, summaries: [...b.summaries, text] } : b,
        ),
      })),
    [commit],
  );
  const gotAttempt = useCallback(
    (a: Attempt) => {
      onAttempt(a);
      summary(a.summary);
    },
    [onAttempt, summary],
  );
  const gotEar = useCallback(
    (r: PracticeSession) => {
      record(r);
      summary(
        (r.corrected ? "Guided retry" : "Blind match") +
          " · " +
          Math.round(Math.abs((r.corrected ?? r.first).cents)) +
          " cents from target",
      );
    },
    [record, summary],
  );
  const gotSong = useCallback(
    (r: SongResult) => {
      recordSong(r);
      summary(r.title + " · " + r.score + "% in tune");
    },
    [recordSong, summary],
  );
  const playNote = useCallback(
    async (n: number, sustain = false) => {
      try {
        if (!sustain)
          return (
            (await audio.playPhrase(
              [
                {
                  pitch: note(n, settings.tuning),
                  startTime: 0,
                  duration: 1.7,
                },
              ],
              settings.volume,
            )) !== null
          );
        await audio.play(
          frequency(n, settings.tuning),
          settings.volume,
          sustain,
        );
        return true;
      } catch {
        return false;
      }
    },
    [audio, settings],
  );
  if (solo)
    return (
      <>
        <button className="text-button" onClick={() => choose(null)}>
          Back to Training
        </button>
        <ResponseDrill
          skill={solo}
          s={s}
          easy={false}
          audio={audio}
          onSave={onAttempt}
        />
      </>
    );
  if (!session)
    return (
      <>
        <section className="panel stats training-plan">
          <h2>Today’s session</h2>
          <div className="training-length" aria-label="Session length">
            {[
              [10, "Quick"],
              [20, "Standard"],
              [30, "Extended"],
            ].map(([m, label]) => (
              <button
                className="soft"
                aria-pressed={minutes === m}
                key={m}
                onClick={() => length(Number(m))}
              >
                <b>{label}</b>
                <small>{m} min</small>
              </button>
            ))}
          </div>
          <label className="training-select">
            Focus{" "}
            <select
              aria-label="Focus"
              value={focus}
              onChange={(e) => setFocus(e.target.value as Focus)}
            >
              {focuses.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <p>{advice.reason}</p>
          <details>
            <summary>Session outline</summary>
            <ol>
              {plannedSkills(focus, minutes).map((k, i) => (
                <li key={i}>{skills[k].title}</li>
              ))}
            </ol>
          </details>
          {advice.offerLevel && (
            <label>
              <input
                type="checkbox"
                checked={wider}
                onChange={(e) => approve(e.target.checked)}
              />{" "}
              Try three-note melodies today
            </label>
          )}
          <div className="report-actions">
            <button className="primary" onClick={start}>
              <Play size={16} />
              Start session
            </button>
          </div>
        </section>
        <h2 className="training-subtitle">Practice one skill</h2>
        <div className="warmup-library">
          {(["melody", "attack", "coord"] as const).map((k) => (
            <button
              className="panel warmup-card"
              key={k}
              onClick={() => choose(k)}
            >
              {k === "melody" ? <Ear /> : <AudioLines />}
              <strong>{skills[k].title}</strong>
              <small>{skills[k].purpose}</small>
            </button>
          ))}
        </div>
      </>
    );
  if (session.finished)
    return (
      <section className="panel stats">
        <h2>Session reflection</h2>
        <SessionNotes session={session} />
        <div className="training-controls">
          {(["comfort", "effort"] as const).map((k) => (
            <label key={k}>
              {k === "comfort" ? "Vocal comfort" : "Perceived effort"}{" "}
              <select
                value={session[k]}
                onChange={(e) => commit((v) => ({ ...v, [k]: e.target.value }))}
              >
                <option value="">Optional</option>
                {(k === "comfort"
                  ? ["Comfortable", "Mixed", "Uncomfortable"]
                  : ["Low", "Moderate", "High"]
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p>
          {session.effort === "High" || session.comfort === "Uncomfortable"
            ? "Rest for now. Next time, choose a shorter session in an easy range."
            : session.blocks.some((b) => b.summaries.length)
              ? "Next time, repeat one phrase at the same settings and compare your first landing."
              : "Next time, try a single listening exercise when you feel ready."}
        </p>
        <button className="soft" onClick={leave}>
          Back to Training
        </button>
      </section>
    );
  if (!block) return null;
  return (
    <>
      <header className="session-line">
        <span>
          {session.focus} · Exercise {session.cursor + 1} of{" "}
          {session.blocks.length}
        </span>
        <small>
          Session elapsed{" "}
          <b>
            {duration(
              session.blocks.reduce((total, b) => total + b.elapsed, 0),
            )}
          </b>
        </small>
      </header>
      {playing ? (
        <div key={session.cursor + "-" + repeat}>
          {musicDrills[block.skill] ? (
            <MusicDrill
              audio={audio}
              s={settings}
              initial={musicDrills[block.skill]}
              sessionId={session.id}
              onDone={summary}
              listeningOnly={session.focus === "Listening only"}
            />
          ) : block.skill === "theory" ? (
            <Learn
              sessionId={session.id}
              key={lesson}
              index={lesson}
              change={setLesson}
              audio={audio}
              s={settings}
            />
          ) : block.skill === "uke" ? (
            <UkuleleStudio sessionId={session.id} audio={audio} s={settings} />
          ) : block.skill === "arrangement" ? (
            <SongWorkshop
              sessionId={session.id}
              audio={audio}
              s={settings}
              onResult={gotSong}
            />
          ) : block.skill === "ear" ? (
            <Exercise
              releaseOnLeave
              blind
              audio={audio}
              s={settings}
              play={playNote}
              record={gotEar}
            />
          ) : block.skill === "song" ? (
            <Songs audio={audio} s={settings} onResult={gotSong} fitOnOpen />
          ) : (
            <ResponseDrill
              skill={block.skill}
              s={settings}
              easy={block.easy}
              audio={audio}
              initialLevel={session.melodyLevel ?? 1}
              sessionId={session.id}
              onSave={gotAttempt}
            />
          )}
        </div>
      ) : (
        <p role="status">Session paused. Take as much time as you need.</p>
      )}
      <section className="session-actions" aria-label="Session controls">
        <div className="report-actions">
          {playing ? (
            <button className="soft" onClick={pause}>
              <Pause size={15} />
              Pause / rest
            </button>
          ) : (
            <button
              className="primary"
              onClick={() => {
                lastTick.current = performance.now();
                play(true);
              }}
            >
              <Play size={15} />
              Resume session
            </button>
          )}
          <button className="soft" onClick={() => move(false)}>
            Complete exercise
          </button>
          <button className="text-button" onClick={() => move(true)}>
            Skip
          </button>
        </div>
        {session.focus === "Quiet practice" && (
          <p>
            Use an easy voiced hum or oo at conversational volume. Whispering is
            unnecessary.
          </p>
        )}
        <details>
          <summary>Session options</summary>
          <p>
            About {Math.round(block.budget / 60)} minutes planned for this
            exercise. {skills[block.skill].avoid}
          </p>
          <p>
            Stop if you feel pain, burning, unusual hoarseness, or significant
            discomfort.
          </p>
          <div className="report-actions">
            <button className="soft" onClick={() => reset((n) => n + 1)}>
              Repeat exercise
            </button>
            <button
              className="soft"
              disabled={block.easy}
              onClick={() => {
                commit((v) => ({
                  ...v,
                  blocks: v.blocks.map((b, i) =>
                    i === v.cursor ? { ...b, easy: true } : b,
                  ),
                }));
                reset((n) => n + 1);
              }}
            >
              {block.easy ? "Easier range selected" : "Make this easier"}
            </button>
            <button
              className="soft"
              onClick={() => {
                pause();
                commit((v) => ({ ...v, finished: true }));
              }}
            >
              Finish session early
            </button>
          </div>
        </details>
        {block.summaries.length > 0 && (
          <p>Latest take · {block.summaries.at(-1)}</p>
        )}
      </section>
    </>
  );
}
function SessionNotes({ session }: { session: TrainingSession }) {
  return (
    <>
      <p>
        {session.focus} ·{" "}
        {duration(session.blocks.reduce((n, b) => n + b.elapsed, 0))} practice
        time
      </p>
      <ul>
        {session.blocks
          .filter(
            (b) => b.state !== "ready" || b.elapsed >= 1 || b.summaries.length,
          )
          .map((b, i) => (
            <li key={i}>
              <b>{skills[b.skill].title}</b> ·{" "}
              {b.state === "skipped" ? "skipped" : duration(b.elapsed)}
              {b.summaries.length ? " · " + b.summaries.at(-1) : ""}
            </li>
          ))}
      </ul>
    </>
  );
}
export function TrainingHistory({
  sessions,
  attempts,
  audio,
  s,
}: {
  sessions: TrainingSession[];
  attempts: Attempt[];
  audio: StudioAudio;
  s: Settings;
}) {
  const [selectedClip, selectClip] = useState<string | null>(null);
  if (!sessions.length && !attempts.length) return null;
  return (
    <section className="panel stats">
      <h2>Training history</h2>
      {sessions.map((v) => (
        <details key={v.id}>
          <summary>
            {new Date(v.date).toLocaleDateString()} · {v.focus} ·{" "}
            {v.finished ? "Finished" : "In progress"}
          </summary>
          <SessionNotes session={v} />
          <p>
            {[v.comfort, v.effort && v.effort + " effort"]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </details>
      ))}
      {attempts.length > 0 && (
        <details>
          <summary>Practice takes ({attempts.length})</summary>
          {attempts.map((a) => (
            <div className="session" key={a.id}>
              <div>
                <b>{skills[a.skill].title}</b>
                <small>
                  {new Date(a.date).toLocaleString()} ·{" "}
                  {a.guided ? "Guided" : "Blind"} · {a.summary}
                </small>
                {a.recall?.relative != null && (
                  <small>Relative intervals {a.recall.relative}%</small>
                )}
                {a.rhythm != null && <small>Rhythm {a.rhythm}%</small>}
                {a.clip && (
                  <button
                    className="soft"
                    onClick={() =>
                      selectClip(selectedClip === a.id ? null : a.id)
                    }
                  >
                    {selectedClip === a.id ? "Close take" : "Listen to take"}
                  </button>
                )}
                {selectedClip === a.id && (
                  <TakePlayback id={a.clip} audio={audio} volume={s.volume} />
                )}
              </div>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
