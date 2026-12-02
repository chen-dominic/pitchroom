import { useEffect, useRef, useState } from "react";
import {
  Check,
  Ear,
  Headphones,
  Play,
  RotateCcw,
  Square,
  Target,
} from "lucide-react";
import type { StudioAudio } from "../audio/input";
import {
  StableHold,
  targetRangeHigh,
  note,
  pitch,
  randomTarget,
  score,
  type PracticeSession,
} from "../core/music";
import type { Settings } from "../core/store";
import { TakePlayback } from "./TakePlayback";
import type { PlayTone } from "./Live";
import { countIn, countNumber } from "../training/voice";
type Phase = "count" | "idle" | "setup" | "listen" | "held" | "sing" | "result";
export function Exercise({
  blind,
  releaseOnLeave = false,
  audio,
  s,
  play,
  record,
}: {
  blind: boolean;
  releaseOnLeave?: boolean;
  audio: StudioAudio;
  s: Settings;
  play: PlayTone;
  record: (r: PracticeSession) => void;
}) {
  const [phase, set] = useState<Phase>("idle"),
    [target, setTarget] = useState(s.low),
    [difficulty, diff] = useState("Beginner"),
    [result, setResult] = useState<PracticeSession | null>(null),
    [progress, meter] = useState(0),
    [delta, feedback] = useState<number | null>(null);
  const [count, setCount] = useState(3);
  const [clipId, setClipId] = useState<string | null>();
  const seq = useRef(0),
    group = useRef(""),
    current = useRef<PracticeSession | null>(null),
    hold = useRef(new StableHold()),
    firstHold = useRef(new StableHold());
  const timeout = useRef<ReturnType<typeof setTimeout>>(),
    next = useRef<() => void>(() => {});
  const beginner = blind && difficulty === "Beginner";
  const openedInput = useRef(false);
  const hint = !blind || !!current.current;
  useEffect(
    () => () => {
      seq.current++;
      clearTimeout(timeout.current);
      audio.stopReference();
      if (releaseOnLeave && openedInput.current) audio.stop();
    },
    [audio, releaseOnLeave],
  );
  async function begin(kind: "new" | "retry" | "replay") {
    clearTimeout(timeout.current);
    const id = ++seq.current;
    set(kind === "replay" ? "held" : "setup");
    if (!group.current)
      group.current = crypto.randomUUID?.() ?? String(Date.now());
    let n = target;
    if (kind === "new") {
      n = randomTarget(
        s.low,
        s.high,
        beginner,
        phase === "idle" ? undefined : target,
      );
      current.current = null;
      setResult(null);
      setTarget(n);
    }
    hold.current.reset();
    firstHold.current.reset();
    feedback(null);
    meter(0);
    if (audio.state !== "active") openedInput.current = true;
    if (audio.state !== "active" && !(await audio.start(s.device))) {
      if (seq.current === id) set("idle");
      return;
    }
    if (seq.current !== id) return;
    if (!(await play(n, kind === "replay"))) {
      if (seq.current === id) set("idle");
      return;
    }
    if (seq.current !== id || kind === "replay") return;
    set("listen");
    timeout.current = setTimeout(
      () => void cueSinging(id),
      Math.max(0, audio.gatedUntil - performance.now()),
    );
  }
  async function cueSinging(id: number) {
    if (id !== seq.current) return;
    if (!releaseOnLeave) {
      set("sing");
      return;
    }
    try {
      const start = await countIn(audio, s.volume);
      if (id !== seq.current) return;
      if (start === null) {
        set("idle");
        return;
      }
      const tick = () => {
        if (id !== seq.current) return;
        const seconds = (start - performance.now()) / 1000;
        if (seconds <= 0) {
          set("sing");
          return;
        }
        setCount(countNumber(seconds));
        set("count");
        timeout.current = setTimeout(tick, 60);
      };
      tick();
    } catch {
      if (id === seq.current) set("idle");
    }
  }
  function stopReplay() {
    seq.current++;
    audio.stopReference();
    void cueSinging(seq.current);
  }
  useEffect(() => {
    if (phase !== "held") return;
    const visibility = () => {
      if (document.hidden) {
        seq.current++;
        audio.stopReference();
        set("sing");
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [audio, phase]);
  useEffect(() => {
    next.current = () => void begin("new");
  });
  useEffect(() => {
    if (phase !== "sing") return;
    let done = false;
    const start = Math.max(performance.now(), audio.gatedUntil);
    const take = s.saveAudio ? audio.capture(start, 120) : null;
    let firstVoice: number | undefined;
    function observe(o: { time: number; hz: number | null }) {
      if (done || o.time < start) return;
      if (o.hz && firstVoice === undefined) firstVoice = o.time;
      const m = o.hz ? pitch(o.hz, s.tuning) : null;
      if (hint) feedback(m === null ? null : Math.round((m - target) * 100));
      const first =
        !blind && !current.current
          ? firstHold.current.push(o.time, m, 0.32)
          : null;
      const create = (v: number): PracticeSession => ({
        id: crypto.randomUUID(),
        group: group.current,
        date: Date.now(),
        mode: blind ? "Ear training" : "Practice",
        target,
        conditions: { tuning: s.tuning, tolerance: s.tolerance, hold: s.hold },
        first: score(v, target, s.tolerance),
      });
      // Guided rounds retain the first stable attempt even if the singer adjusts mid-round.
      if (!blind && !current.current && first !== null)
        current.current = create(first);
      const value = hold.current.push(
        o.time,
        m,
        s.hold,
        blind ? undefined : target,
        s.tolerance,
      );
      meter(hold.current.progress);
      if (value === null) return;
      done = true;
      let r = current.current;
      if (!r) r = create(value);
      else r = { ...r, corrected: score(value, target, s.tolerance) };
      const from = Math.max(start, (firstVoice ?? start) - 80, o.time - 120000);
      const reference = [
        {
          pitch: note(target, s.tuning),
          startTime: 0,
          duration: (o.time - from) / 1000,
        },
      ];
      setClipId(
        s.saveAudio
          ? (take?.finish(
              from,
              o.time,
              {
                resultId: r.id,
                title: note(target, s.tuning, s.flats).name,
                exercise: r.mode + (result ? " · retry" : ""),
              },
              reference,
            ) ?? null)
          : undefined,
      );
      current.current = r;
      record(r);
      setResult(r);
      set("result");
      if (!blind && s.auto)
        timeout.current = setTimeout(() => {
          if (audio.state === "active") next.current();
        }, 2500);
    }
    audio.listeners.add(observe);
    return () => {
      audio.listeners.delete(observe);
      take?.cancel();
    };
  }, [audio, blind, hint, phase, record, result, s, target]);
  useEffect(() => {
    if (
      audio.state !== "requesting" &&
      audio.state !== "active" &&
      ["listen", "held", "sing", "setup", "count"].includes(phase)
    ) {
      seq.current++;
      clearTimeout(timeout.current);
      set("idle");
    }
  }, [audio.state, phase]);
  const hidden = blind && !result,
    scored = result?.corrected ?? result?.first;
  return (
    <section className="panel exercise">
      <div className="exercise-top">
        <span className="section-title">
          {blind ? <Ear /> : <Target />}
          {blind ? "Blind pitch match" : "Guided pitch match"}
        </span>
        {blind && (
          <select
            aria-label="Difficulty"
            disabled={phase !== "idle" && phase !== "result"}
            value={difficulty}
            onChange={(e) => diff(e.target.value)}
          >
            <option value="Beginner">Beginner · up to one octave</option>
            <option value="Intermediate">Intermediate · full range</option>
          </select>
        )}
      </div>
      <div className="exercise-stage">
        <div className="exercise-icon">
          {phase === "result" && scored?.correct ? <Check /> : <Headphones />}
        </div>
        <small
          role="status"
          className={phase === "count" ? "take-count" : undefined}
        >
          {phase === "count"
            ? "Sing in " + count
            : phase === "idle"
              ? "Ready to practice"
              : phase === "listen" || phase === "held"
                ? "Listen to the reference"
                : phase === "setup"
                  ? "Preparing audio"
                  : phase === "result"
                    ? "Round complete"
                    : "Your turn to sing"}
        </small>
        <h2>
          {phase === "idle"
            ? blind
              ? "Match it by ear"
              : "Find your target"
            : hidden
              ? "Hidden note"
              : note(target, s.tuning, s.flats).name}
        </h2>
        <p>
          {phase === "idle"
            ? blind
              ? "Hear one note, then sing it back from memory."
              : "Listen to a reference, then hold the same pitch."
            : phase === "sing"
              ? hint
                ? delta === null
                  ? "Sing a steady note"
                  : Math.abs(delta) <= s.tolerance
                    ? "In tune · keep holding"
                    : Math.abs(delta) +
                      " cents " +
                      (delta > 0 ? "sharp · sing lower" : "flat · sing higher")
                : "Hold your first steady note for " + s.hold + " s."
              : phase === "result" && scored
                ? "You sang " +
                  note(scored.midi, s.tuning, s.flats).name +
                  " · " +
                  Math.abs(Math.round(scored.cents)) +
                  " cents " +
                  (scored.correct
                    ? "· in tune"
                    : scored.cents > 0
                      ? "sharp"
                      : "flat")
                : phase === "held"
                  ? "Stop the reference when you’re ready to sing."
                  : phase === "listen"
                    ? "Wait for the tone to finish."
                    : phase === "count"
                      ? "Breathe in and imagine the note."
                      : "Allow microphone access to continue."}
        </p>
        {phase === "sing" && (
          <progress
            value={progress}
            max={1}
            aria-label="Steady note duration"
          />
        )}
        <div className="exercise-actions">
          {(phase === "idle" || phase === "result") && (
            <button className="primary" onClick={() => void begin("new")}>
              <Play />
              {phase === "idle" ? "Start exercise" : "Next note"}
            </button>
          )}
          {phase === "result" && (
            <button className="soft" onClick={() => void begin("retry")}>
              <RotateCcw />
              Guided retry
            </button>
          )}
          {(phase === "sing" || phase === "held") && (
            <button
              className="soft"
              aria-pressed={phase === "held"}
              onClick={() =>
                phase === "held" ? stopReplay() : void begin("replay")
              }
            >
              {phase === "held" ? <Square /> : <Play />}
              {phase === "held" ? "Stop reference" : "Listen again"}
            </button>
          )}
        </div>
      </div>
      {phase === "result" && (
        <TakePlayback
          id={clipId}
          audio={audio}
          volume={s.volume}
          onListen={() => clearTimeout(timeout.current)}
        />
      )}
      <div className="exercise-meta">
        <span>
          Range{" "}
          <b>
            {note(s.low, s.tuning, s.flats).name} –{" "}
            {
              note(targetRangeHigh(s.low, s.high, beginner), s.tuning, s.flats)
                .name
            }
          </b>
        </span>
        <span>
          Hold <b>{s.hold} s</b>
        </span>
        <span>
          Tolerance <b>±{s.tolerance} ¢</b>
        </span>
      </div>
    </section>
  );
}
