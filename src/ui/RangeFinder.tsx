import { useCallback, useEffect, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import { note, pitch, type PitchObservation } from "../core/music";
import { save, type Settings } from "../core/store";
import {
  countIn,
  countNumber,
  RangeHold,
  rangeSummary,
  readRange,
  type RangeReading,
  type RangeResult,
} from "../training/voice";

export function RangeFinder({
  audio,
  s,
  apply,
}: {
  audio: StudioAudio;
  s: Settings;
  apply: (v: Partial<Settings>) => void;
}) {
  const [stage, stageTo] = useState<
    "intro" | "center" | "lower" | "upper" | "result"
  >("intro");
  const [phase, setPhase] = useState<
    "ready" | "prepare" | "count" | "sing" | "review" | "reference"
  >("ready");
  const [center, setCenter] = useState<number | null>(null),
    [target, setTarget] = useState<number | null>(null);
  const [readings, setReadings] = useState<RangeReading[]>([]),
    [latest, setLatest] = useState(readRange);
  const [heard, setHeard] = useState<number | null>(null),
    [progress, setProgress] = useState(0),
    [count, setCount] = useState(3),
    [message, notify] = useState("");
  const id = useRef(0),
    frame = useRef(0),
    ownsMic = useRef(false),
    listener = useRef<((o: PitchObservation) => void) | null>(null);
  const name = (n: number) => note(n, s.tuning, s.flats).name;
  const clear = useCallback(() => {
    id.current++;
    cancelAnimationFrame(frame.current);
    audio.stopReference();
    if (listener.current) audio.listeners.delete(listener.current);
    listener.current = null;
  }, [audio]);
  const stop = useCallback(() => {
    clear();
    if (ownsMic.current) {
      ownsMic.current = false;
      audio.stop();
    }
  }, [audio, clear]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        stop();
        setPhase((p) => (p === "review" ? p : "ready"));
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [stop]);
  function start() {
    stop();
    stageTo("center");
    setPhase("ready");
    setCenter(null);
    setTarget(null);
    setReadings([]);
    setHeard(null);
    notify("");
  }
  async function preview() {
    if (target === null) return;
    clear();
    const token = id.current;
    setPhase("reference");
    notify("");
    try {
      const t = await audio.playPhrase(
        [{ pitch: note(target, s.tuning), duration: 1.6, startTime: 0 }],
        s.volume,
      );
      if (token !== id.current) return;
      if (t === null) {
        setPhase("ready");
        return;
      }
      const tick = () => {
        if (token !== id.current) return;
        if (performance.now() >= audio.gatedUntil) setPhase("ready");
        else frame.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (token === id.current) {
        setPhase("ready");
        notify("Could not play the reference.");
      }
    }
  }
  async function measure() {
    clear();
    const token = id.current;
    setPhase("prepare");
    setHeard(null);
    setProgress(0);
    notify("");
    try {
      if (audio.state !== "active") {
        ownsMic.current = true;
        const ok = await audio.start(s.device);
        if (token !== id.current) return;
        if (!ok) {
          ownsMic.current = false;
          setPhase("ready");
          return;
        }
      }
      const cue = await countIn(audio, s.volume);
      if (token !== id.current) return;
      if (cue === null) {
        setPhase("ready");
        return;
      }
      setCount(3);
      setPhase("count");
      const hold = new RangeHold(s.tuning, s.confidence);
      listener.current = (o) => {
        if (token !== id.current || o.time < cue) return;
        const n = hold.observe(o);
        setProgress(hold.progress);
        setHeard(o.hz ? Math.round(pitch(o.hz, s.tuning)) : null);
        if (n === null) return;
        const detected = Math.round(n);
        clear();
        setHeard(detected);
        setReadings((prev) => [
          ...prev,
          { midi: detected, comfortable: false },
        ]);
        setPhase("review");
      };
      audio.listeners.add(listener.current);
      const tick = (now: number) => {
        if (token !== id.current) return;
        if (audio.state !== "active" || now > cue + 8000) {
          clear();
          setPhase("ready");
          notify(
            audio.state === "active"
              ? "No steady note yet. Rest, then try an easy sustained hum."
              : "The microphone stopped. Start a new take when ready.",
          );
          return;
        }
        if (now < cue) setCount(countNumber((cue - now) / 1000));
        else setPhase("sing");
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch {
      if (token === id.current) {
        stop();
        setPhase("ready");
        notify("Audio could not start. Check your microphone and try again.");
      }
    }
  }
  function finish(rows: RangeReading[]) {
    stop();
    const result: RangeResult = { v: 1, date: Date.now(), readings: rows };
    const saved = save("range.v1", result);
    setLatest(result);
    stageTo("result");
    setPhase("ready");
    notify(
      saved
        ? ""
        : "Storage is unavailable. This result is available for this visit.",
    );
  }
  function next(
    direction: "lower" | "upper",
    midi: number,
    rows: RangeReading[],
  ) {
    if (direction === "lower" && midi < 36) {
      next(
        "upper",
        (center ?? rows.find((r) => r.comfortable)!.midi) + 1,
        rows,
      );
      return;
    }
    if (direction === "upper" && midi > 84) {
      finish(rows);
      return;
    }
    stageTo(direction);
    setTarget(midi);
    setHeard(null);
    setProgress(0);
    setPhase("ready");
    notify("");
  }
  function accept() {
    if (heard === null) return;
    const rows = readings.map((r, i) =>
      i === readings.length - 1 ? { ...r, comfortable: true } : r,
    );
    setReadings(rows);
    if (stage === "center") {
      setCenter(heard);
      next("lower", heard - 1, rows);
    } else if (stage === "lower") next("lower", heard - 1, rows);
    else next("upper", heard + 1, rows);
  }
  const busy = ["prepare", "reference", "count", "sing"].includes(phase);
  const match =
    heard !== null &&
    heard >= 36 &&
    heard <= 84 &&
    (target === null || heard === target);
  if (stage === "intro" || stage === "result") {
    const summary = rangeSummary(latest?.readings ?? []);
    return (
      <section className="panel stats range-finder">
        <h2>{stage === "result" ? "Your range today" : "Find my range"}</h2>
        <p>
          Start with an easy hum. Explore one semitone at a time below it, then
          above it. You decide when to turn around.
        </p>
        {latest && (
          <div className="range-result">
            <small>
              {new Date(latest.date).toLocaleDateString()} · Latest check
            </small>
            <h3>
              {summary.comfortable?.map(name).join(" – ") ??
                "No comfortable notes confirmed"}
            </h3>
            <p>Comfortable notes you confirmed</p>
            {summary.heard && (
              <p>
                Steady notes the microphone heard ·{" "}
                {summary.heard.map(name).join(" – ")}
              </p>
            )}
            <p>
              This checks the notes you explored today. Your comfortable range
              may vary between sessions.
            </p>
            {summary.comfortable &&
              summary.comfortable[0] !== summary.comfortable[1] && (
                <button
                  className="soft"
                  disabled={
                    s.low === summary.comfortable[0] &&
                    s.high === summary.comfortable[1]
                  }
                  onClick={() => {
                    apply({
                      low: summary.comfortable![0],
                      high: summary.comfortable![1],
                    });
                    notify("Practice range updated.");
                  }}
                >
                  Use this range for practice
                </button>
              )}
          </div>
        )}
        <button className="primary" onClick={start}>
          {latest ? "Check my range again" : "Begin range check"}
        </button>
        {message && <p role="status">{message}</p>}
      </section>
    );
  }
  return (
    <section className="panel stats range-finder">
      <small>
        {stage === "center"
          ? "1 of 3 · Starting pitch"
          : stage === "lower"
            ? "2 of 3 · Lower notes"
            : "3 of 3 · Upper notes"}
      </small>
      <h2>
        {target === null ? "Find an easy starting note" : "Try " + name(target)}
      </h2>
      <p>
        {stage === "center"
          ? "Hum where your speaking voice feels easy. After the countdown, hold one steady note for about a second."
          : "Listen to the target, then sing it back on oo at an easy volume. Stop exploring this direction as soon as the next note feels effortful."}
      </p>
      <div
        role="status"
        className={phase === "count" ? "take-count" : "range-listening"}
      >
        {phase === "count"
          ? "Sing in " + count
          : phase === "prepare"
            ? "Preparing microphone…"
            : phase === "reference"
              ? "Listen to the target…"
              : phase === "sing"
                ? "Sing now · " + (heard === null ? "listening" : name(heard))
                : phase === "review"
                  ? "Heard " + name(heard!)
                  : message || "Ready when you are"}
      </div>
      {phase === "sing" && (
        <progress aria-label="Steady pitch" max={1} value={progress} />
      )}
      {phase === "review" && (
        <p>
          {match
            ? "Could you sing that again easily? Confirm it to include it in your comfortable range."
            : target === null
              ? "Choose an easy note between C2 and C6 for this check."
              : "That was a different note. Replay the target, or finish this direction."}
        </p>
      )}
      <div className="report-actions">
        {busy ? (
          <button
            className="soft"
            onClick={() => {
              stop();
              setPhase("ready");
            }}
          >
            Cancel take
          </button>
        ) : (
          <>
            {phase === "review" && match && (
              <button className="primary" onClick={accept}>
                That felt comfortable
              </button>
            )}
            {target !== null && (
              <button className="soft" onClick={() => void preview()}>
                Hear target
              </button>
            )}
            <button
              className={phase === "review" ? "soft" : "primary"}
              onClick={() => void measure()}
            >
              {phase === "review" ? "Try again" : "Start my take"}
            </button>
            {stage === "lower" && (
              <button
                className="soft"
                onClick={() => next("upper", center! + 1, readings)}
              >
                Explore upper notes
              </button>
            )}
            {center !== null && (
              <button className="soft" onClick={() => finish(readings)}>
                Finish range check
              </button>
            )}
          </>
        )}
      </div>
      <p>
        Stop if you feel pain or significant discomfort. You can finish with the
        notes you already have.
      </p>
    </section>
  );
}
