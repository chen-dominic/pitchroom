import { RotateCw } from "lucide-react";
import { PitchScale } from "./Tuner";
import { RangeTimer } from "../assessment/rangeSearch";
import { useEffect, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import type { RecordingWindow } from "../audio/recordings";
import { note, pitch, type PitchObservation } from "../core/music";
import type { Settings } from "../core/store";
import { countNumber } from "../training/voice";
import { measure, definitions } from "../assessment/measure";
import {
  advance,
  aliasFor,
  blankAnnotation,
  coordinations,
  efforts,
  storeTrace,
  tags,
  type Annotation,
  type Attempt,
  type Session,
} from "../assessment/session";
import { difficult, fmt, name } from "../assessment/report";
import { TakePlayback } from "./TakePlayback";

export type EditSession = (update: (s: Session) => Session) => void;
export function Annotate({
  value,
  onChange,
}: {
  value: Annotation;
  onChange: (a: Annotation) => void;
}) {
  return (
    <div className="lab-annotation">
      <h3>How did that note feel?</h3>
      <p>Choose an effort level, or leave it open.</p>
      <div className="lab-ratings">
        {efforts.map((text, i) => (
          <button
            key={text}
            aria-pressed={value.effort === i + 1}
            onClick={() =>
              onChange({
                ...value,
                effort: value.effort === i + 1 ? null : i + 1,
              })
            }
          >
            <strong>{i + 1}</strong>
            {text}
          </button>
        ))}
      </div>
      <details>
        <summary>Add a coordination, tag or observation</summary>
        <label>
          Perceived coordination
          <select
            value={value.coordination}
            onChange={(e) =>
              onChange({ ...value, coordination: e.target.value })
            }
          >
            <option value="">Unspecified</option>
            {coordinations.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <div className="lab-tags">
          {tags.map((t) => (
            <button
              key={t}
              aria-pressed={value.tags.includes(t)}
              onClick={() =>
                onChange({
                  ...value,
                  tags: value.tags.includes(t)
                    ? value.tags.filter((x) => x !== t)
                    : [...value.tags, t],
                })
              }
            >
              {t}
            </button>
          ))}
        </div>
        <label>
          What did you notice?
          <textarea
            maxLength={1500}
            value={value.text}
            onChange={(e) => onChange({ ...value, text: e.target.value })}
          />
        </label>
      </details>
    </div>
  );
}
export function Measurements({ a }: { a: Attempt }) {
  return (
    <details>
      <summary>Measurements and recording conditions</summary>
      <dl className="lab-data">
        {Object.entries(a.result.metrics).map(([k, v]) => (
          <div key={k}>
            <dt title={definitions[k as keyof typeof definitions]}>
              {k.replace(/([A-Z])/g, " $1")}
            </dt>
            <dd>{fmt(v)}</dd>
          </div>
        ))}
      </dl>
      <p>
        Target {fmt(a.result.target.hz, " Hz")} · A4 {a.config.tuning} Hz · ±
        {a.config.tolerance} cents · confidence threshold {a.config.confidence}{" "}
        · {a.input.deviceAlias ?? "Unidentified input"} ·{" "}
        {fmt(a.input.sampleRateHz, " Hz")}
      </p>
      <p>
        Raw extremes{" "}
        {[a.result.rawLow, a.result.rawHigh]
          .map((x) =>
            x
              ? name(x.midi) +
                " (" +
                (x.flags.join(", ") || "sustained support") +
                ")"
              : "unavailable",
          )
          .join(" / ")}
      </p>
    </details>
  );
}

export function AssessmentTake({
  session: s,
  audio,
  settings,
  edit,
  back,
}: {
  session: Session;
  audio: StudioAudio;
  settings: Settings;
  edit: EditSession;
  back: () => void;
}) {
  const [stage, stageTo] = useState("ready"),
    [count, setCount] = useState(3),
    [liveMidi, setLiveMidi] = useState<number | null>(null),
    [replayCount, setReplayCount] = useState(0),
    [elapsed, setElapsed] = useState(0),
    [msg, say] = useState("");
  const giveUp = useRef(false);
  const serial = useRef(0),
    raf = useRef(0),
    capture = useRef<RecordingWindow | null>(null),
    ownsMic = useRef(false);
  const point = s.plan[s.cursor],
    target = note(point.midi, s.config.tuning, settings.flats),
    latest = s.attempts.filter((x) => x.index === s.cursor).at(-1);
  const caution = latest && difficult(latest),
    busy = stage !== "ready";
  useEffect(() => {
    const previousConfidence = audio.confidence;
    audio.confidence = s.config.confidence;
    const stop = () => {
      serial.current++;
      cancelAnimationFrame(raf.current);
      capture.current?.cancel();
      capture.current = null;
      audio.stopReference();
      if (ownsMic.current) {
        ownsMic.current = false;
        audio.stop();
      }
    };
    const hide = () => {
      if (document.hidden) {
        stop();
        stageTo("ready");
        say("Paused. Your completed takes are saved.");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      audio.confidence = previousConfidence;
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [audio, s.config.confidence]);
  function cancel() {
    serial.current++;
    cancelAnimationFrame(raf.current);
    capture.current?.cancel();
    capture.current = null;
    audio.stopReference();
    stageTo("ready");
  }
  async function take(session = s) {
    const point = session.plan[session.cursor];
    const target = note(point.midi, session.config.tuning, settings.flats);
    cancel();
    const ticket = serial.current;
    giveUp.current = false;
    stageTo("prepare");
    say("");
    setLiveMidi(null);
    setElapsed(0);
    try {
      if (audio.state !== "active") {
        ownsMic.current = true;
        const ok = await audio.start(settings.device);
        if (ticket !== serial.current) return;
        if (!ok) {
          stageTo("ready");
          return;
        }
      }
      const sec = s.config.durationMs / 1000;
      const prev = session.plan[session.cursor - 1];
      const from =
        s.glide && prev && Math.abs(prev.midi - point.midi) === 1
          ? prev.midi
          : point.midi;
      const reference = {
        pitch: note(from, s.config.tuning),
        startTime: 0,
        duration: 1.1,
        contour: [
          { at: 0, midi: from },
          { at: 0.45, midi: point.midi },
          { at: 1, midi: point.midi },
        ],
      };
      const start = await audio.playPhrase(
        [
          reference,
          ...[1.6, 2.6, 3.6].map((startTime) => ({
            pitch: note(85),
            startTime,
            duration: 0.055,
          })),
        ],
        settings.volume,
      );
      if (ticket !== serial.current) return;
      if (start === null) {
        stageTo("ready");
        return;
      }
      const cue = start + 4600;
      let windowStart = cue;
      let firstCorrect: number | null = null;
      const timer = new RangeTimer();
      const reviewSeconds = 30;
      capture.current = s.saveAudio
        ? audio.capture(cue, session.guidedRange ? reviewSeconds : sec)
        : null;
      const input = {
        ...audio.inputConditions(),
        deviceAlias: aliasFor(audio.inputDevice()),
      };
      const observations: PitchObservation[] = [];
      let lastTime = -Infinity;
      function tick(now: number) {
        if (ticket !== serial.current) return;
        if (audio.state !== "active") {
          cancel();
          say("The microphone stopped. Your earlier takes are saved.");
          return;
        }
        const next = audio.history.filter(
          (o) =>
            o.time >= cue &&
            o.time > lastTime &&
            (session.guidedRange || o.time <= cue + s.config.durationMs),
        );
        for (const o of next) {
          if (session.guidedRange) {
            const inTune =
              o.hz !== null &&
              o.clarity >= s.config.confidence &&
              Math.round(pitch(o.hz, s.config.tuning)) === point.midi;
            timer.observe(o.time, inTune && o.time >= audio.gatedUntil);
            if (inTune && firstCorrect === null) firstCorrect = o.time;
          }
          observations.push(o);
          lastTime = o.time;
          if (session.guidedRange && timer.earnedMs >= 2000) break;
        }
        const end = session.guidedRange
          ? Math.max(cue + 1, lastTime)
          : cue + s.config.durationMs;
        if (session.guidedRange) {
          windowStart = Math.max(
            firstCorrect ?? cue,
            end - reviewSeconds * 1000,
          );
          while (observations.length && observations[0].time < windowStart)
            observations.shift();
        }
        if (now < cue - 3000) stageTo("listen");
        else if (now < cue) {
          stageTo("count");
          setCount(countNumber((cue - now) / 1000));
        } else if (
          session.guidedRange
            ? timer.earnedMs < 2000 && !giveUp.current
            : now < end
        ) {
          stageTo("sing");
          setElapsed(
            session.guidedRange ? timer.earnedMs / 1000 : (now - cue) / 1000,
          );
          const reading = audio.history.at(-1);
          setLiveMidi(
            reading?.hz &&
              reading.time >= audio.gatedUntil &&
              reading.clarity >= s.config.confidence &&
              now - reading.time <= 125
              ? pitch(reading.hz, s.config.tuning)
              : null,
          );
        } else {
          const config = session.guidedRange
            ? { ...s.config, durationMs: Math.max(1, end - windowStart) }
            : s.config;
          const id = crypto.randomUUID(),
            measured = measure(observations, windowStart, point.midi, config);
          const recordingId =
            capture.current?.finish(
              windowStart,
              end,
              {
                resultId: id,
                title: "Assessment · " + target.name,
                exercise: s.mode,
              },
              [
                {
                  pitch: target,
                  startTime: 0,
                  duration: config.durationMs / 1000,
                },
              ],
            ) ?? null;
          capture.current = null;
          const attempt: Attempt = {
            id,
            index: session.cursor,
            direction: point.direction,
            date: Date.now(),
            config,
            ...(session.guidedRange
              ? {
                  searchMs: Math.round((firstCorrect ?? end) - cue),
                  earnedMs: timer.earnedMs,
                  rangeMatch: "nearest-note" as const,
                }
              : {}),
            input,
            recordingId,
            hasTrace: false,
            result: measured.result,
            annotation: {
              ...blankAnnotation(),
              effort: giveUp.current ? 4 : null,
            },
          };
          edit((prev) => ({ ...prev, attempts: [...prev.attempts, attempt] }));
          if (s.saveTrace)
            void storeTrace(id, measured.trace).then((ok) => {
              if (ok)
                edit((prev) => ({
                  ...prev,
                  attempts: prev.attempts.map((a) =>
                    a.id === id ? { ...a, hasTrace: true } : a,
                  ),
                }));
              else if (ticket === serial.current)
                say(
                  "Pitch trace storage was unavailable. The measurements are retained.",
                );
            });
          stageTo("ready");
          return;
        }
        raf.current = requestAnimationFrame(tick);
      }
      raf.current = requestAnimationFrame(tick);
    } catch {
      if (ticket === serial.current) {
        cancel();
        say("Audio could not start. Check the input and try again.");
      }
    }
  }
  function move(action: Parameters<typeof advance>[1]) {
    cancel();
    say("");
    edit((prev) => advance(prev, action));
  }
  const status =
    stage === "prepare"
      ? "Preparing microphone…"
      : stage === "listen"
        ? "Listen to the reference"
        : stage === "count"
          ? "Sing in " + count
          : stage === "sing"
            ? "Sing now · " +
              (liveMidi === null
                ? "Listening…"
                : note(liveMidi, s.config.tuning, settings.flats).name)
            : latest
              ? latest.result.quality === "matched"
                ? "Steady target confirmed"
                : latest.result.quality === "limited"
                  ? "Pitch heard · target hold unconfirmed"
                  : "Too little reliable pitch"
              : "Ready when you are";
  if (s.guidedRange) {
    function next(action: "continue" | "turn") {
      const nextSession = advance(s, action);
      edit((prev) => advance(prev, action));
      if (nextSession.status === "open") void take(nextSession);
    }
    const after = advance(s, "continue");
    const directionLabel =
      after.status !== "open"
        ? "See my range"
        : after.plan[after.cursor].midi < point.midi
          ? "Try a lower note"
          : "Try a higher note";
    const heading =
      point.direction === "Starting note"
        ? "Your starting note"
        : point.direction === "Descending"
          ? "Exploring lower notes"
          : "Exploring higher notes";
    return (
      <section className="panel stats lab-panel">
        <div className="lab-top">
          <small>
            {heading} · {target.name}
          </small>
          <button className="text-button" onClick={back}>
            Pause
          </button>
        </div>
        <h2>
          {busy
            ? status
            : latest
              ? "How did that feel?"
              : point.direction === "Starting note"
                ? "Match your first note"
                : "Ready for this note?"}
        </h2>
        {stage === "sing" && (
          <div
            className="range-pitch-meter"
            aria-label="Pitch relative to target"
          >
            <PitchScale
              cents={
                liveMidi === null
                  ? null
                  : Math.round((liveMidi - point.midi) * 100)
              }
              span={100}
              bandCents={50}
            />
            <small>
              {liveMidi === null
                ? "Listening for your voice"
                : Math.round(liveMidi) === point.midi
                  ? "On target · counting"
                  : liveMidi < point.midi
                    ? "Sing a little higher"
                    : "Sing a little lower"}
            </small>
          </div>
        )}
        {busy ? (
          <p role="status">
            {stage === "sing"
              ? elapsed > 0
                ? "Time on " +
                  target.name +
                  " · " +
                  elapsed.toFixed(1) +
                  " / 2.0 s"
                : "Find " +
                  target.name +
                  " at your own pace. Collect two seconds on pitch."
              : "Listen for the note and the three ticks."}
          </p>
        ) : latest ? (
          <>
            <p>
              {latest.earnedMs === 2000
                ? "You reached two seconds on " + target.name + "."
                : latest.annotation.effort === 4
                  ? "Marked too difficult."
                  : latest.result.quality === "matched"
                    ? "You held " + target.name + "."
                    : latest.result.quality === "limited"
                      ? "We heard your voice, but couldn’t confirm " +
                        target.name +
                        "."
                      : "We couldn’t pick up a steady note."}
            </p>
            <div className="report-actions">
              {(
                [
                  [2, "Easy"],
                  [3, "Took some effort"],
                  [4, "Too difficult"],
                ] as const
              ).map(([effort, label]) => (
                <button
                  key={effort}
                  className="soft"
                  aria-pressed={latest.annotation.effort === effort}
                  onClick={() =>
                    edit((prev) => ({
                      ...prev,
                      attempts: prev.attempts.map((a) =>
                        a.id === latest.id
                          ? { ...a, annotation: { ...a.annotation, effort } }
                          : a,
                      ),
                    }))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            {latest.annotation.effort === 4 &&
              s.mode !== "Quick range test" && (
                <p>
                  {after.status === "open"
                    ? "Let’s leave the lower notes there and try above your starting hum."
                    : "You can finish here and see the notes you found."}
                </p>
              )}
          </>
        ) : (
          <p>
            {point.direction === "Starting note"
              ? "We heard " + target.name + " in your hum. "
              : ""}
            Listen to the note, then sing it back on “oo” after the ticks.
          </p>
        )}
        <div className="report-actions">
          {(!busy || stage === "sing") && (
            <button
              className="soft range-replay"
              aria-label="Replay note"
              title={"Replay " + target.name}
              onClick={() => {
                setReplayCount((n) => n + 1);
                void audio
                  .play(target.frequency, settings.volume)
                  .catch(() => say("Could not replay the note."));
              }}
            >
              <RotateCw
                key={replayCount}
                size={18}
                aria-hidden="true"
                className={replayCount ? "replay-turn" : undefined}
              />
            </button>
          )}
          {stage === "sing" && (
            <button
              className="soft"
              onClick={() => {
                giveUp.current = true;
              }}
            >
              Too difficult
            </button>
          )}
          {busy ? (
            <>
              <button
                className="soft"
                onClick={() => {
                  cancel();
                  if (ownsMic.current) {
                    ownsMic.current = false;
                    audio.stop();
                  }
                }}
              >
                Cancel note
              </button>
              {point.direction === "Descending" && (
                <button
                  className="soft"
                  onClick={() => {
                    cancel();
                    next("turn");
                  }}
                >
                  Switch to higher notes
                </button>
              )}
            </>
          ) : latest ? (
            <>
              <button
                className="primary"
                disabled={
                  s.mode === "Quick range test" &&
                  latest.annotation.effort === null
                }
                onClick={() => next("continue")}
              >
                {directionLabel}
              </button>
              {(latest.annotation.effort ?? 0) < 4 && !difficult(latest) && (
                <button className="soft" onClick={() => void take()}>
                  Try again
                </button>
              )}
              {point.direction === "Descending" &&
                after.status === "open" &&
                after.plan[after.cursor].direction === "Descending" && (
                  <button className="soft" onClick={() => next("turn")}>
                    Switch to higher notes
                  </button>
                )}
            </>
          ) : (
            <button className="primary" onClick={() => void take()}>
              {point.direction === "Starting note"
                ? "Hear my first note"
                : "Hear this note"}
            </button>
          )}
          {(busy || !latest || after.status === "open") && (
            <button className="text-button" onClick={() => move("finish")}>
              Finish here
            </button>
          )}
        </div>
        {msg && <p role="status">{msg}</p>}
      </section>
    );
  }
  return (
    <section className="panel stats lab-panel">
      <div className="lab-top">
        <small>
          {s.mode} · {s.cursor + 1} of {s.plan.length}
        </small>
        <button className="text-button" onClick={back}>
          Save &amp; pause
        </button>
      </div>
      <h2>
        {target.name} <small>{point.direction}</small>
      </h2>
      <p>
        Listen, breathe during the three ticks, then sing “
        {s.conditions.vowel.toLowerCase()}” for {s.config.durationMs / 1000}{" "}
        seconds at your chosen volume.
      </p>
      <div
        className={stage === "count" ? "take-count" : "lab-cue"}
        role="status"
      >
        {status}
        {stage === "sing" && <small>{elapsed.toFixed(1)} s</small>}
      </div>
      {latest && !busy && (
        <>
          <div className="lab-facts">
            <span>
              Longest steady hold{" "}
              <b>
                {fmt(
                  latest.result.metrics.longestStableMs === null
                    ? null
                    : latest.result.metrics.longestStableMs / 1000,
                  " s",
                )}
              </b>
            </span>
            <span>
              Pitch coverage{" "}
              <b>{fmt(latest.result.metrics.coveragePct, "%")}</b>
            </span>
          </div>
          <Annotate
            value={latest.annotation}
            onChange={(annotation) =>
              edit((prev) => ({
                ...prev,
                attempts: prev.attempts.map((a) =>
                  a.id === latest.id ? { ...a, annotation } : a,
                ),
              }))
            }
          />
          {(latest.recordingId || s.saveAudio) && (
            <TakePlayback
              id={latest.recordingId}
              audio={audio}
              volume={settings.volume}
            />
          )}
          <Measurements a={latest} />
        </>
      )}
      {caution && (
        <p role="status" className="alert">
          Stop exploring this direction. Rest or finish with the takes you have.
          Stop singing if there is pain, burning or unusual hoarseness.
        </p>
      )}
      <div className="report-actions">
        {busy ? (
          <button
            className="soft"
            onClick={() => {
              cancel();
              if (ownsMic.current) {
                ownsMic.current = false;
                audio.stop();
              }
            }}
          >
            Cancel take
          </button>
        ) : (
          <>
            {!caution && (
              <button
                className={latest ? "soft" : "primary"}
                onClick={() => void take()}
              >
                {latest ? "Retry note" : "Start take"}
              </button>
            )}
            {latest && !caution && (
              <button className="primary" onClick={() => move("continue")}>
                {s.cursor === s.plan.length - 1 ? "See results" : "Next note"}
              </button>
            )}
            {!latest && (
              <button className="soft" onClick={() => move("skip")}>
                Skip note
              </button>
            )}
            {point.direction !== "Starting note" && (
              <button className="soft" onClick={() => move("turn")}>
                Finish this direction
              </button>
            )}
          </>
        )}
        <button className="text-button" onClick={() => move("finish")}>
          Finish assessment
        </button>
      </div>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
