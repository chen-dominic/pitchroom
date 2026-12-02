import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Mic,
  Play,
  Square,
} from "lucide-react";
import type { StudioAudio } from "../audio/input";
import type { RecordingWindow } from "../audio/recordings";
import { note, pitch, type PitchObservation } from "../core/music";
import type { Settings } from "../core/store";
import {
  routines,
  previousWarmupScores,
  warmupPlan,
  type Routine,
  type WarmupSession,
} from "../core/warmups";
import { SongScorer, RESPONSE_TAIL_SECONDS } from "../songs/scoring";
import { TakePlayback } from "./TakePlayback";

type Props = {
  audio: StudioAudio;
  s: Settings;
  sessions: WarmupSession[];
  onComplete: (session: WarmupSession) => void;
};
type Run = {
  plan: ReturnType<typeof warmupPlan>;
  start: number;
  preview: boolean;
};

function Piano({
  low,
  high,
  target,
  voice,
  s,
}: {
  low: number;
  high: number;
  target: number | null;
  voice: number | null;
  s: Settings;
}) {
  // Keep the exercise in view and include the actual octave if the singer is outside it.
  const first = Math.floor(Math.min(low, voice ?? low) / 12) * 12;
  const last = Math.max(
    first + 11,
    Math.ceil((Math.max(high, voice ?? high) + 1) / 12) * 12 - 1,
  );
  const keys = Array.from(
    { length: last - first + 1 },
    (_, i) => first + i,
  ).filter((n) => [0, 2, 4, 5, 7, 9, 11].includes(n % 12));
  const name = (n: number) => note(n, s.tuning, s.flats).name;
  const key = (n: number, black: boolean) => (
    <div
      className={
        (black ? "black-key" : "white-key") +
        (target === n ? " selected" : "") +
        (voice === n ? " heard" : "")
      }
      data-note={name(n)}
    >
      {!black && (keys.length <= 14 || n % 12 === 0) && <span>{name(n)}</span>}
    </div>
  );
  return (
    <div
      className="keybed warmup-piano"
      role="img"
      aria-label={`Target ${target === null ? "rest" : name(target)}, microphone ${voice === null ? "no pitch" : name(voice)}`}
    >
      {keys.map((n) => (
        <div className="keyslot" key={n}>
          {key(n, false)}
          {[0, 2, 5, 7, 9].includes(n % 12) && key(n + 1, true)}
        </div>
      ))}
    </div>
  );
}

export function Warmups(props: Props) {
  const [selected, select] = useState<Routine | null>(null);
  if (selected)
    return <Trainer {...props} routine={selected} back={() => select(null)} />;
  return (
    <div className="warmup-library">
      {routines.map((r) => (
        <button
          key={r.name}
          className="panel warmup-card"
          onClick={() => select(r)}
        >
          <span className="warmup-contour" aria-hidden="true">
            {r.offsets.map((n, i) => (
              <i key={i} style={{ height: 9 + n * 3 }} />
            ))}
          </span>
          <strong>{r.name}</strong>
          <small>{r.focus}</small>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  );
}

function Trainer({
  routine,
  back,
  audio,
  s,
  onComplete,
  sessions,
}: Props & { routine: Routine; back: () => void }) {
  const [bpm, tempo] = useState(84),
    [click, metronome] = useState(true),
    [guide, melody] = useState(true);
  const [run, setRun] = useState<Run | null>(null),
    [pending, setPending] = useState(false);
  const [done, finish] = useState<WarmupSession | null>(null),
    [message, notify] = useState(""),
    [time, clock] = useState(0);
  const [voice, hear] = useState<number | null>(null),
    [clip, setClip] = useState<string | null>();
  const generation = useRef(0),
    ownsMic = useRef(false),
    capture = useRef<RecordingWindow | null>(null);
  const plan = useMemo(
    () => warmupPlan(routine, s.low, s.high, bpm, s.tuning),
    [routine, s.low, s.high, bpm, s.tuning],
  );
  const name = (n: number) => note(n, s.tuning, s.flats).name;
  const release = useCallback(() => {
    generation.current++;
    audio.stopReference();
    capture.current?.cancel();
    capture.current = null;
    if (ownsMic.current) {
      ownsMic.current = false;
      audio.stop();
    }
  }, [audio]);
  const stop = useCallback(() => {
    release();
    setRun(null);
    setPending(false);
    hear(null);
    clock(0);
  }, [release]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      release();
    };
  }, [release, stop]);
  useEffect(() => {
    if (run && !run.preview && audio.state !== "active") {
      stop();
      notify("Microphone disconnected. Start again when you’re ready.");
    }
  }, [audio.state, run, stop]);

  async function begin(preview: boolean) {
    const id = ++generation.current;
    setPending(true);
    finish(null);
    setClip(undefined);
    notify("");
    hear(null);
    clock(0);
    try {
      if (!preview && audio.state !== "active") {
        ownsMic.current = true;
        const ready = await audio.start(s.device);
        if (id !== generation.current) return;
        if (!ready) {
          ownsMic.current = false;
          setPending(false);
          return;
        }
      }
      const sequence = preview
        ? warmupPlan(routine, s.low, s.high, bpm, s.tuning, true)
        : plan;
      const start = await audio.playWarmup(
        preview || guide ? sequence.steps : [],
        sequence.duration,
        s.volume,
        sequence.seconds,
        click,
        !preview,
      );
      if (id !== generation.current) return;
      if (start === null) {
        stop();
        return;
      }
      const lead = sequence.countIn * sequence.seconds;
      if (!preview && s.saveAudio)
        capture.current = audio.capture(
          start + lead * 1000,
          sequence.duration - lead + RESPONSE_TAIL_SECONDS,
        );
      setRun({ plan: sequence, start, preview });
      setPending(false);
    } catch {
      if (id === generation.current) {
        stop();
        notify("Audio could not start. Check your device and try again.");
      }
    }
  }

  useEffect(() => {
    if (!run) return;
    const { plan: sequence, start, preview } = run;
    const id = generation.current;
    const scorer = preview
      ? null
      : new SongScorer(
          sequence.steps,
          start,
          s.tuning,
          s.tolerance,
          s.confidence,
        );
    function observe(o: PitchObservation) {
      if (id !== generation.current) return;
      scorer?.observe(o);
      hear(o.hz ? Math.round(pitch(o.hz, s.tuning)) : null);
    }
    if (!preview) audio.listeners.add(observe);
    let frame = 0,
      last = -Infinity;
    const tick = (now: number) => {
      if (id !== generation.current) return;
      const elapsed = Math.max(0, (now - start) / 1000);
      if (
        elapsed >=
        sequence.duration + (preview ? 0 : RESPONSE_TAIL_SECONDS)
      ) {
        if (scorer && audio.state === "active") {
          const session = {
            id: crypto.randomUUID(),
            date: Date.now(),
            name: routine.name,
            bpm,
            low: sequence.low,
            high: sequence.high,
            rounds: sequence.roundStarts.length,
            assessment: {
              guide,
              metronome: click,
              tuning: s.tuning,
              tolerance: s.tolerance,
              confidence: s.confidence,
              result: scorer.finish(),
            },
          };
          const lead = sequence.countIn * sequence.seconds;
          const reference = sequence.steps.map((step) => ({
            ...step,
            startTime: step.startTime - lead,
          }));
          if (s.saveAudio)
            setClip(
              capture.current?.finish(
                start + lead * 1000,
                start + (sequence.duration + RESPONSE_TAIL_SECONDS) * 1000,
                {
                  resultId: session.id,
                  title: routine.name,
                  exercise: "Vocal warm-up",
                  responseDelayMs: session.assessment.result?.responseDelayMs,
                },
                reference,
              ) ?? null,
            );
          capture.current = null;
          onComplete(session);
          finish(session);
        }
        setRun(null);
        hear(null);
        clock(0);
        return;
      }
      if (now - last >= 30) {
        clock(elapsed);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      audio.listeners.delete(observe);
    };
  }, [
    audio,
    bpm,
    click,
    guide,
    onComplete,
    routine,
    run,
    s.confidence,
    s.saveAudio,
    s.tolerance,
    s.tuning,
    stop,
  ]);

  const sequence = run?.plan ?? plan;
  const beat = Math.floor(time / sequence.seconds);
  const step = run
    ? sequence.steps.find(
        (e) => time >= e.startTime && time < e.startTime + e.duration,
      )
    : sequence.steps[0];
  const target = step?.pitch?.midi ?? null;
  const round = sequence.roundStarts.filter((b) => b <= beat).length;
  const busy = !!run || pending;
  const status = pending
    ? "Preparing audio…"
    : !run
      ? "Starting note"
      : beat < sequence.countIn
        ? "Count in · " + (sequence.countIn - beat)
        : !step
          ? "Take a breath"
          : run.preview
            ? "Listen to the pattern"
            : "Round " + round + " of " + sequence.roundStarts.length;
  return (
    <>
      <button className="text-button back-library" onClick={back}>
        <ChevronLeft size={16} />
        All warm-ups
      </button>
      <section className="panel stats warmup-trainer">
        <h2>{routine.name}</h2>
        <p>{routine.cue}</p>
        {done ? (
          <div className="warmup-stage">
            <b role="status">Warm-up complete</b>
            <WarmupScore
              session={done}
              previous={previousWarmupScores(sessions).get(done.id)}
            />
          </div>
        ) : (
          <div className="warmup-stage">
            <div className="warmup-status">
              <b role="status">{status}</b>
              <span>
                {name(plan.low)}–{name(plan.high)} · {plan.roundStarts.length}{" "}
                rounds
              </span>
            </div>
            <div className="warmup-notes">
              <div>
                <small>
                  <i className="target-mark" />
                  Target
                </small>
                <strong>{target === null ? "—" : name(target)}</strong>
              </div>
              <div>
                <small>
                  <i className="voice-mark" />
                  Your voice
                </small>
                <strong>{voice === null ? "—" : name(voice)}</strong>
              </div>
            </div>
            <Piano
              low={plan.low}
              high={plan.high}
              target={target}
              voice={voice}
              s={s}
            />
            {run && (
              <progress
                aria-label="Warm-up progress"
                value={time}
                max={sequence.duration}
              />
            )}
          </div>
        )}
        <div className="warmup-options">
          <label className="tempo-control">
            Tempo <b>{bpm} BPM</b>
            <input
              type="range"
              min="60"
              max="132"
              step="2"
              value={bpm}
              disabled={busy}
              onChange={(e) => tempo(Number(e.target.value))}
            />
          </label>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={click}
              onChange={(e) => metronome(e.target.checked)}
            />{" "}
            Metronome
          </label>
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={guide}
              onChange={(e) => melody(e.target.checked)}
            />{" "}
            Guide notes
          </label>
        </div>
        <div className="report-actions">
          {busy ? (
            <button className="soft" onClick={stop}>
              <Square size={15} />
              Stop
            </button>
          ) : (
            <>
              <button className="primary" onClick={() => void begin(false)}>
                <Mic size={16} />
                {done ? "Repeat warm-up" : "Start warm-up"}
              </button>
              <button className="soft" onClick={() => void begin(true)}>
                <Play size={16} />
                Hear pattern
              </button>
            </>
          )}
        </div>
        {done && <TakePlayback id={clip} audio={audio} volume={s.volume} />}
        {message && <p role="status">{message}</p>}
      </section>
      <aside className="tip">
        <Headphones size={18} />
        Speaker playback can raise a guided score. Use headphones or switch off
        Guide notes for a clearer reading.
      </aside>
    </>
  );
}

function WarmupScore({
  session,
  previous,
}: {
  session: WarmupSession;
  previous?: number;
}) {
  const a = session.assessment;
  if (!a) return <small>Unscored session</small>;
  const mode = a.guide ? "Guide on" : "Guide off";
  const result = a.result;
  if (!result)
    return <p>{mode} · No reliable pitch detected during the notes.</p>;
  const delta = previous === undefined ? null : result.score - previous;
  const perRound = Math.ceil(result.notes.length / session.rounds);
  return (
    <div className="warmup-score">
      <p>
        <strong>{result.score}% in tune</strong> · {mode}
        {result.scoringVersion && (
          <small className="response-timing">
            {result.responseDelayMs
              ? result.responseDelayMs +
                " ms response delay allowed · " +
                result.rawScore +
                "% at original timing"
              : "Timing checked · no response adjustment"}
          </small>
        )}
      </p>
      <small>
        {delta === null
          ? "First score at these settings"
          : delta === 0
            ? "Same score as last time at these settings"
            : `${delta > 0 ? "+" : ""}${delta} percentage points since last time at these settings`}
      </small>
      <details>
        <summary>Note-by-note scores</summary>
        <p>
          Pitch detected for {result.coverage}% of note time. Each score shows
          the share of note time within ±{a.tolerance} cents of the target.
        </p>
        {Array.from({ length: session.rounds }, (_, round) => (
          <div key={round}>
            <b>Round {round + 1}</b>
            <div className="phrase-strip">
              {result.notes
                .slice(round * perRound, (round + 1) * perRound)
                .map((n, i) => (
                  <div key={i}>
                    <b>{n.name}</b>
                    <span>{n.coverage === 0 ? "No pitch" : n.score + "%"}</span>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </details>
    </div>
  );
}

export function WarmupHistory({
  sessions,
  s,
}: {
  sessions: WarmupSession[];
  s: Settings;
}) {
  if (!sessions.length) return null;
  const previous = previousWarmupScores(sessions);
  return (
    <section className="panel stats">
      <h2>Vocal warm-ups</h2>
      {sessions.map((r) => (
        <div className="session" key={r.id}>
          <div>
            <strong>{r.name}</strong>
            <small>
              {new Date(r.date).toLocaleString()} · {r.rounds} rounds · {r.bpm}{" "}
              BPM · {note(r.low, s.tuning, s.flats).name}–
              {note(r.high, s.tuning, s.flats).name}
            </small>
            <WarmupScore session={r} previous={previous.get(r.id)} />
          </div>
        </div>
      ))}
    </section>
  );
}
