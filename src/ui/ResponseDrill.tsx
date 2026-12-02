import { useEffect, useMemo, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import type { RecordingWindow } from "../audio/recordings";
import { note, pitch, type PitchObservation } from "../core/music";
import { signed, HoldCapture } from "../core/holds";
import type { Settings } from "../core/store";
import { routines, warmupPlan } from "../core/warmups";
import { SongScorer, RESPONSE_TAIL_SECONDS } from "../songs/scoring";
import type { Step } from "../songs/song";
import {
  makeMelody,
  segmentNotes,
  recallScore,
  rhythmScore,
  attackMeasurement,
} from "../training/analysis";
import { skills, type Attempt, type Skill } from "../training/session";
import { TakePlayback } from "./TakePlayback";
import { MelodyEvidence } from "./MelodyEvidence";
import { PhraseMap } from "./PhraseMap";

import { countIn, countNumber, glides, glideStep } from "../training/voice";

type Phase =
  | "idle"
  | "listening"
  | "ready"
  | "preparing"
  | "count"
  | "sing"
  | "result";
const clockEnd = (steps: Step[]) =>
  steps.at(-1)!.startTime + steps.at(-1)!.duration;
const seed = () => Math.floor(Math.random() * 65536);
function Comparison({
  steps,
  attempt,
  s,
}: {
  steps: Step[];
  attempt: Attempt;
  s: Settings;
}) {
  const notes = [...attempt.target, ...attempt.sung.map((x) => x.midi)];
  const low = Math.min(...notes) - 1,
    span = Math.max(...notes) - low + 1;
  const duration = Math.max(clockEnd(steps), attempt.sung.at(-1)?.end ?? 0);
  const y = (m: number) => 62 - (56 * (m - low)) / span;
  return (
    <figure className="training-comparison">
      <figcaption>Purple · target &nbsp; Green · sung</figcaption>
      <svg
        viewBox="0 0 600 70"
        preserveAspectRatio="none"
        role="img"
        aria-label="Target and detected notes on a common pitch and time scale"
      >
        {steps.map((p, i) =>
          p.contour ? (
            <polyline
              key={i}
              points={p.contour
                .map((point) =>
                  [
                    (600 * (p.startTime + point.at * p.duration)) / duration,
                    y(point.midi),
                  ].join(","),
                )
                .join(" ")}
              fill="none"
              stroke="var(--purple)"
              strokeWidth="3"
            />
          ) : (
            p.pitch && (
              <rect
                key={i}
                x={(600 * p.startTime) / duration}
                y={y(p.pitch.midi) - 3}
                width={Math.max(1, (600 * p.duration) / duration - 1)}
                height="4"
                fill="var(--purple)"
              />
            )
          ),
        )}
        {attempt.sung.map((n, i) => (
          <rect
            key={i}
            x={(600 * n.start) / duration}
            y={y(n.midi) + 1}
            width={Math.max(1, (600 * (n.end - n.start)) / duration)}
            height="4"
            fill="#348c71"
          />
        ))}
      </svg>
      <p>
        Target ·{" "}
        {attempt.target.map((n) => note(n, s.tuning, s.flats).name).join(" → ")}
        <br />
        Detected ·{" "}
        {attempt.glide
          ? "Green marks show the microphone pitch. Gaps indicate unclear pitch."
          : attempt.sung
              .map((n) => note(n.midi, s.tuning, s.flats).name)
              .join(" → ") || "No distinct notes"}
      </p>
    </figure>
  );
}
export function ResponseDrill({
  skill,
  s,
  audio,
  easy,
  initialLevel = 1,
  sessionId,
  onSave,
}: {
  skill: Skill;
  s: Settings;
  audio: StudioAudio;
  easy: boolean;
  initialLevel?: number;
  sessionId?: string;
  onSave: (a: Attempt) => void;
}) {
  const [variant, variation] = useState(seed),
    [level, setLevel] = useState(easy ? 1 : initialLevel),
    [mode, setMode] = useState<"recall" | "timed">("recall");
  const [guided, guide] = useState(!["melody", "attack"].includes(skill)),
    [phase, setPhase] = useState<Phase>("idle"),
    [progress, meter] = useState(0);
  const [latest, result] = useState<Attempt | null>(null),
    [message, notify] = useState("");
  const version = useRef(0),
    frame = useRef(0),
    mic = useRef(false),
    take = useRef<RecordingWindow | null>(null),
    observe = useRef<((o: PitchObservation) => void) | null>(null),
    finishNow = useRef<(() => void) | null>(null);
  const [pace, setPace] = useState("Unhurried");
  const [glide, setGlide] = useState(0);
  const [width, setWidth] = useState(easy ? 2 : 5);
  const span = Math.min(width, s.high - s.low);
  const [base, setBase] = useState(Math.floor((s.low + s.high - span) / 2));
  const scale = pace === "Original" ? 1 : pace === "Long holds" ? 2.5 : 1.7;
  const steps = useMemo<Step[]>(() => {
    if (skill === "coord")
      return [glideStep(glide, base, base + span, s.tuning, 3 * scale)];
    let sequence: Step[];
    if (skill === "melody")
      sequence = makeMelody(level, s.low, s.high, s.tuning, variant);
    else if (skill === "hum")
      sequence = warmupPlan(
        routines[0],
        s.low,
        s.high,
        easy ? 72 : 84,
        s.tuning,
        true,
      ).steps;
    else
      sequence = [
        {
          pitch: note(
            s.low + (variant % (s.high - s.low + 1)),
            s.tuning,
            s.flats,
          ),
          duration: skill === "control" ? 3 : 1.6,
          startTime: 0,
        },
      ];
    return sequence.map((step) => ({
      ...step,
      startTime: step.startTime * scale,
      duration: step.duration * scale,
    }));
  }, [
    skill,
    easy,
    s.low,
    s.high,
    s.tuning,
    s.flats,
    variant,
    level,
    scale,
    glide,
    base,
    span,
  ]);
  function clear() {
    version.current++;
    cancelAnimationFrame(frame.current);
    audio.stopReference();
    take.current?.cancel();
    take.current = null;
    if (observe.current) audio.listeners.delete(observe.current);
    observe.current = null;
    finishNow.current = null;
    if (mic.current && audio.state === "requesting") {
      audio.stop();
      mic.current = false;
    }
  }
  const clearRef = useRef(clear);
  clearRef.current = clear;
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        clearRef.current();
        setPhase("idle");
        result(null);
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      clearRef.current();
      if (mic.current) audio.stop();
    };
  }, [audio]);
  const liveTrace = useRef<{ time: number; midi: number }[]>([]);
  const exposed = useRef(guided);
  function reset() {
    clear();
    setPhase("idle");
    result(null);
    notify("");
    meter(0);
  }
  async function listen() {
    if (latest || guided) exposed.current = true;
    clear();
    const id = version.current;
    result(null);
    notify("");
    setPhase("listening");
    try {
      const start = await audio.playPhrase(steps, s.volume);
      if (id !== version.current || start === null) return;
      const wait = (t: number) => {
        if (id !== version.current) return;
        if (t >= audio.gatedUntil) setPhase("ready");
        else frame.current = requestAnimationFrame(wait);
      };
      frame.current = requestAnimationFrame(wait);
    } catch {
      if (id === version.current) {
        setPhase("idle");
        notify("Reference playback failed. Check your output and try again.");
      }
    }
  }
  async function respond() {
    clear();
    const id = version.current;
    result(null);
    notify("");
    setPhase("preparing");
    try {
      if (audio.state !== "active") {
        mic.current = true;
        const ready = await audio.start(s.device);
        if (id !== version.current) return;
        if (!ready) {
          mic.current = false;
          setPhase("ready");
          return;
        }
      }
      const singingCue = await countIn(audio, s.volume);
      if (id !== version.current) return;
      if (singingCue === null) {
        setPhase("ready");
        return;
      }
      const start = singingCue;
      const duration = clockEnd(steps);
      const timed = skill === "melody" && mode === "timed";
      const window = timed
        ? duration + RESPONSE_TAIL_SECONDS
        : Math.max(5, duration * 1.8 + 2);
      const observations: PitchObservation[] = [];
      liveTrace.current = [];
      const scorer = timed
        ? new SongScorer(steps, start, s.tuning, s.tolerance, s.confidence)
        : null;
      const target = steps.map((x) => x.pitch!.midi);
      take.current = s.saveAudio ? audio.capture(start, window) : null;
      observe.current = (o) => {
        if (o.time >= start && o.time <= start + window * 1000) {
          observations.push(o);
          if (skill === "coord" && o.hz && o.clarity >= s.confidence)
            liveTrace.current.push({
              time: (o.time - start) / 1000,
              midi: pitch(o.hz, s.tuning),
            });
          scorer?.observe(o);
        }
      };
      audio.listeners.add(observe.current);
      setPhase("count");
      meter(-3);
      function finish() {
        if (id !== version.current) return;
        const end = Math.min(performance.now(), start + window * 1000);
        const trace =
          skill === "coord"
            ? observations
                .filter((o) => o.hz && o.clarity >= s.confidence)
                .map((o) => ({
                  midi: pitch(o.hz!, s.tuning),
                  start: o.time,
                  end: o.time + 25,
                }))
            : [];
        const notes = segmentNotes(observations, s.tuning, s.confidence);
        const attack =
          skill === "attack"
            ? attackMeasurement(
                observations,
                target[0],
                s.tuning,
                s.tolerance,
                s.confidence,
              )
            : null;
        if (!notes.length && !attack && trace.length < 4) {
          clear();
          setPhase("ready");
          notify(
            "No reliable voiced segment yet. Replay the reference and try again when ready.",
          );
          return;
        }
        const recall =
            skill === "coord" ? null : recallScore(target, notes, s.tolerance),
          timing = scorer?.finish();
        let summary = recall
          ? `Pitch recall ${recall.absolute}%`
          : "Attempt complete";
        if (skill === "coord")
          summary =
            glides[glide].name +
            " · " +
            (trace.length
              ? note(Math.min(...trace.map((x) => x.midi)), s.tuning, s.flats)
                  .name +
                "–" +
                note(Math.max(...trace.map((x) => x.midi)), s.tuning, s.flats)
                  .name +
                " detected"
              : "Glide complete");
        if (attack)
          summary = `First reliable pitch ${signed(attack.initial)}${attack.settled === null ? " · no settled window" : ` · settled ${signed(attack.settled)}`}`;
        if (skill === "control") {
          const hold = new HoldCapture(target[0], s);
          summary = "A continuous three-second hold was not detected.";
          for (const o of observations) {
            const h = hold.push(o);
            if (h) {
              summary = `Three-second hold · median bias ${signed(h.bias)}, spread ${Math.round(h.spread)} ¢, drift ${signed(h.drift)}`;
              break;
            }
          }
        }
        if (timing)
          summary += ` · timed pitch ${timing.score}% · ${timing.responseDelayMs} ms response adjustment (${timing.rawScore}% original timing)`;
        const a: Attempt = {
          v: 1,
          id: crypto.randomUUID(),
          date: Date.now(),
          sessionId,
          skill,
          level,
          guided: guided || exposed.current,
          mode: timed ? "timed" : "recall",
          tuning: s.tuning,
          tolerance: s.tolerance,
          confidence: s.confidence,
          pace,
          glide: skill === "coord" ? glides[glide].name : undefined,
          target: steps[0].contour?.map((p) => p.midi) ?? target,
          sung: (skill === "coord" ? trace : notes).map((n) => ({
            ...n,
            start: (n.start - start) / 1000,
            end: (n.end - start) / 1000,
          })),
          recall,
          attack,
          rhythm: timed
            ? rhythmScore(steps, notes, start + (timing?.responseDelayMs ?? 0))
            : null,
          timed: timing?.score ?? null,
          timingAdjustment: timing
            ? {
                scoringVersion: timing.scoringVersion,
                responseDelayMs: timing.responseDelayMs,
                rawScore: timing.rawScore,
              }
            : undefined,
          coverage: timing?.coverage ?? null,
          summary,
        };
        a.clip = s.saveAudio
          ? (take.current?.finish(
              start,
              end,
              {
                resultId: a.id,
                title: skills[skill].title,
                exercise: guided ? "Guided response" : "Blind response",
                responseDelayMs: timing?.responseDelayMs,
              },
              steps,
            ) ?? null)
          : undefined;
        take.current = null;
        clear();
        exposed.current = true;
        result(a);
        onSave(a);
        setPhase("result");
      }
      finishNow.current = finish;
      let last = 0;
      const tick = (now: number) => {
        if (id !== version.current) return;
        if (audio.state !== "active") {
          clear();
          setPhase("ready");
          notify("Microphone stopped. You can start another take.");
          return;
        }
        const elapsed = (now - start) / 1000;
        if (elapsed >= window) {
          finish();
          return;
        }
        if (now - last >= 70) {
          last = now;
          if (elapsed >= 0) setPhase("sing");
          meter(elapsed);
        }
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch {
      if (id === version.current) {
        clear();
        setPhase("ready");
        notify("Could not start the take. Check your audio device.");
      }
    }
  }
  const busy = ["listening", "preparing", "count", "sing"].includes(phase);
  const visible = guided || !!latest;
  const attack = latest?.attack;
  return (
    <section
      className="panel stats response-drill"
      aria-label={skills[skill].title}
    >
      <h2>{skills[skill].title}</h2>
      <p>{skill === "coord" ? glides[glide].cue : skills[skill].cue}</p>
      {skill === "coord" && (
        <div className="training-controls">
          <label>
            Exercise{" "}
            <select
              disabled={busy}
              value={glide}
              onChange={(e) => {
                reset();
                setGlide(+e.target.value);
              }}
            >
              {glides.map((g, i) => (
                <option key={g.name} value={i}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Slide width{" "}
            <select
              disabled={busy || s.low === s.high}
              value={span}
              onChange={(e) => {
                reset();
                const n = +e.target.value;
                setWidth(n);
                setBase(Math.min(base, s.high - n));
              }}
            >
              {[
                ...new Set([2, 5, 7].map((n) => Math.min(n, s.high - s.low))),
              ].map((n) => (
                <option key={n} value={n}>
                  {n} semitones
                </option>
              ))}
            </select>
          </label>
          <label>
            Lower note{" "}
            <select
              disabled={busy}
              value={base}
              onChange={(e) => {
                reset();
                setBase(+e.target.value);
              }}
            >
              {Array.from({ length: s.high - s.low - span + 1 }, (_, i) => (
                <option key={i} value={s.low + i}>
                  {note(s.low + i, s.tuning, s.flats).name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="training-controls">
        <label>
          Pace{" "}
          <select
            disabled={busy}
            value={pace}
            onChange={(e) => {
              reset();
              setPace(e.target.value);
            }}
          >
            {["Unhurried", "Long holds", "Original"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <small>{clockEnd(steps).toFixed(1)} s reference</small>
      </div>
      {skill === "coord" && span === 0 && (
        <p>
          Your practice range currently contains one note. Use Find my range
          under Vocal range to explore a wider slide.
        </p>
      )}
      <details>
        <summary>How to practice</summary>
        <ol>
          <li>Listen once and take an easy breath during the three clicks.</li>
          <li>
            {skill === "coord"
              ? "Trace the glide on one breath. Let the tone lighten where it feels natural."
              : skill === "melody"
                ? "Hear the first pitch in your head. Sing each note for as long as the reference held it."
                : skill === "attack"
                  ? "Imagine the first note before you start. Begin the vowel gently and stay on the same pitch."
                  : skill === "hum"
                    ? "Keep your lips lightly together. Connect each step without restarting the hum."
                    : "Keep one easy vowel through the hold; release before you run short of air."}
          </li>
          <li>
            {skill === "coord"
              ? "Listen back for an easy change between sounds. Shorten the slide or stop if it feels strained."
              : "Listen to your take, then the reference. Repeat once with attention to one thing you heard."}
          </li>
        </ol>
      </details>
      {skill === "melody" && (
        <div className="training-controls">
          <label>
            Level{" "}
            <select
              disabled={busy}
              value={level}
              onChange={(e) => {
                reset();
                exposed.current = guided;
                setLevel(+e.target.value);
              }}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Assessment{" "}
            <select
              disabled={busy}
              value={mode}
              onChange={(e) => {
                reset();
                setMode(e.target.value as typeof mode);
              }}
            >
              <option value="recall">Pitch recall</option>
              <option value="timed">Pitch and rhythm</option>
            </select>
          </label>
        </div>
      )}
      {["melody", "attack"].includes(skill) && (
        <label className="training-check">
          <input
            type="checkbox"
            checked={guided}
            disabled={busy}
            onChange={(e) => {
              reset();
              if (e.target.checked) exposed.current = true;
              guide(e.target.checked);
            }}
          />
          Show the target while practicing
        </label>
      )}
      {visible && !latest && (
        <div className="training-guide">
          <b>
            {(
              steps[0].contour?.map(
                (p) => note(p.midi, s.tuning, s.flats).name,
              ) ?? steps.map((p) => p.pitch!.name)
            ).join(" → ")}
          </b>
          {skill === "coord" && <p>Purple · glide &nbsp; Green · your pitch</p>}
          <PhraseMap
            steps={steps}
            duration={clockEnd(steps)}
            time={phase === "sing" ? progress : null}
            voiceTrace={
              skill === "coord" && phase === "sing"
                ? liveTrace.current
                : undefined
            }
          />
        </div>
      )}
      <p role="status" className={phase === "count" ? "take-count" : undefined}>
        {message ||
          {
            idle: "Listen first. You can replay the reference before singing.",
            listening: "Listen to the reference…",
            ready: "Ready when you are. Your turn starts after three clicks.",
            preparing: "Preparing microphone…",
            count: "Sing in " + countNumber(-progress),
            sing: "Your turn · sing now",
            result: "Take complete",
          }[phase]}
      </p>
      {phase === "sing" && (
        <progress
          max={1}
          value={
            progress /
            (mode === "timed"
              ? clockEnd(steps)
              : Math.max(5, clockEnd(steps) * 1.8 + 2))
          }
          aria-label="Response time"
        />
      )}
      {latest && (
        <>
          <strong>{latest.summary}</strong>
          {latest.recall && skill === "melody" && (
            <p>
              Absolute recall {latest.recall.absolute}% · Relative intervals{" "}
              {latest.recall.relative === null
                ? "insufficient notes"
                : latest.recall.relative + "%"}
              . {latest.recall.missed} unmatched targets · {latest.recall.extra}{" "}
              extra detected notes. Connected repetitions may sound like one
              sustained note to the detector.
            </p>
          )}
          {skill === "melody" && (
            <MelodyEvidence value={latest.recall?.comparison} />
          )}
          {latest.timed !== null && (
            <p>
              Rhythm {latest.rhythm ?? "—"}% · detected note starts within 150
              ms of the cue schedule. Timed pitch credits scheduled note time
              sung within ±{s.tolerance} cents. Pitch coverage {latest.coverage}
              %.
            </p>
          )}
          {attack && (
            <p>
              Started{" "}
              {attack.initial < 0
                ? "flat"
                : attack.initial > 0
                  ? "sharp"
                  : "on pitch"}
              {attack.corrected ? " and moved closer to the target" : ""}.
              Entered tolerance{" "}
              {attack.enterMs === null ? "—" : attack.enterMs + " ms"} · first
              stable hold{" "}
              {attack.stableMs === null ? "—" : attack.stableMs + " ms"} ·
              detected extremes {signed(attack.low)} to {signed(attack.high)}.
              Times start at the first reliable voiced segment.
            </p>
          )}
          <Comparison steps={steps} attempt={latest} s={s} />
          <TakePlayback id={latest.clip} audio={audio} volume={s.volume} />
        </>
      )}
      <div className="report-actions">
        {!busy && (
          <button
            className={phase === "ready" ? "soft" : "primary"}
            onClick={() => void listen()}
          >
            {phase === "idle" ? "Hear reference" : "Replay reference"}
          </button>
        )}
        {phase === "ready" && (
          <button className="primary" onClick={() => void respond()}>
            Start my take
          </button>
        )}
        {phase === "sing" && mode !== "timed" && (
          <button className="primary" onClick={() => finishNow.current?.()}>
            Finish take
          </button>
        )}
        {busy && (
          <button className="soft" onClick={reset}>
            Cancel take
          </button>
        )}
        {latest && !guided && (
          <button
            className="soft"
            onClick={() => {
              guide(true);
              void listen();
            }}
          >
            Guided retry
          </button>
        )}
        {!busy && skill !== "coord" && (
          <button
            className="soft"
            onClick={() => {
              reset();
              exposed.current = false;
              variation((v) => v + 1);
              guide(!["melody", "attack"].includes(skill));
            }}
          >
            New target
          </button>
        )}
      </div>
    </section>
  );
}
