import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { recallScore, segmentNotes } from "../training/analysis";
import { StableHold, note, pitch, type PitchObservation } from "../core/music";
import type { RecordingWindow } from "../audio/recordings";
import {
  suggestedLevel,
  nextQuestion,
  drills,
  levels,
  vocalAnswer,
  type Drill,
  type Level,
  type Question,
} from "../musicianship/drills";
import { recordActivity, readActivity } from "../musicianship/activity";
import { Choice, Keyboard, useTransport, type StudioProps } from "./MusicTools";
import { TakePlayback } from "./TakePlayback";
type Phase = "idle" | "reference" | "answer" | "reflect" | "result";
export function MusicDrill({
  audio,
  s,
  initial = drills[0],
  sessionId,
  onDone,
  listeningOnly = false,
}: {
  initial?: Drill;
  sessionId?: string;
  onDone?: (text: string) => void;
  listeningOnly?: boolean;
} & StudioProps) {
  const [kind, setKind] = useState<Drill>(initial),
    [level, setLevel] = useState<Level>(() =>
      suggestedLevel(readActivity(), initial, "Musical context"),
    );
  const [phase, setPhase] = useState<Phase>("idle"),
    [q, setQ] = useState<Question | null>(null),
    [message, msg] = useState(""),
    [clip, setClip] = useState<string | null>(null),
    [confidence, conf] = useState("Unreported"),
    [guidance, guide] = useState<
      "Full guidance" | "Reference only" | "Musical context" | "Blind attempt"
    >("Musical context"),
    [live, setLive] = useState<number | null>(null),
    [effort, setEffort] = useState("Unreported"),
    [reflection, reflect] = useState(false),
    [judgment, judge] = useState("Unreported");
  const observations = useRef<PitchObservation[]>([]);
  const pending = useRef<
    ((judgment: string, confidence: string, effort: string) => void) | null
  >(null);
  const player = useTransport({ audio, s }),
    round = useRef(""),
    attempt = useRef(0),
    generation = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout>>(),
    take = useRef<RecordingWindow | null>(null),
    owned = useRef(false),
    from = useRef(0),
    done = useRef(false);
  const { stop } = player;
  useEffect(() => {
    function clean() {
      generation.current++;
      clearTimeout(timer.current);
      take.current?.cancel();
      take.current = null;
      stop();
      if (owned.current) {
        audio.stop();
        owned.current = false;
      }
    }
    const hide = () => {
      if (document.hidden) {
        clean();
        setPhase("idle");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clean();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [audio, stop]);
  function cancel() {
    pending.current = null;
    generation.current++;
    clearTimeout(timer.current);
    take.current?.cancel();
    take.current = null;
    stop();
    setPhase("idle");
    setClip(null);
    msg("");
    if (owned.current) {
      audio.stop();
      owned.current = false;
    }
  }
  async function start(retry = false) {
    cancel();
    const id = generation.current;
    const next = retry
      ? q
      : nextQuestion(readActivity(), kind, guidance, level, s.low, s.high);
    if (!next) {
      msg(
        "This pattern is wider than your configured practice range. Choose another exercise or change the range in Settings.",
      );
      return;
    }
    if (!retry) {
      round.current = crypto.randomUUID();
      attempt.current = 0;
      conf("Unreported");
    }
    observations.current = [];
    setLive(null);
    setEffort("Unreported");
    judge("Unreported");
    attempt.current++;
    done.current = false;
    setQ(next);
    setPhase("reference");
    if (next.vocal && audio.state !== "active") {
      owned.current = true;
      if (!(await audio.start(s.device))) {
        if (generation.current === id) setPhase("idle");
        return;
      }
    }
    if (generation.current !== id) return;
    const preview =
      next.vocal &&
      (guidance === "Full guidance" || guidance === "Reference only");
    const at = await player.play(
      preview
        ? [
            ...next.events,
            ...(next.phrase ?? [next.target]).map((n) => ({
              pitches: [n],
              seconds: 0.85,
            })),
          ]
        : next.events,
    );
    if (generation.current !== id) return;
    if (at === null) {
      setPhase("idle");
      return;
    }
    timer.current = setTimeout(
      () => {
        if (id !== generation.current) return;
        from.current = performance.now();
        if (next.vocal && s.saveAudio)
          take.current = audio.capture(from.current, 120);
        setPhase("answer");
      },
      Math.max(0, audio.gatedUntil - performance.now()),
    );
  }
  function finish(answer: string | null, midi: number | null) {
    if (!q || done.current) return;
    done.current = true;
    const evaluation = midi !== null ? vocalAnswer(kind, q.target, midi) : null;
    const sung = q.phrase
      ? segmentNotes(observations.current, s.tuning, s.confidence)
      : [];
    const recall =
      q.phrase && sung.length <= 96
        ? recallScore(q.phrase, sung, s.tolerance)
        : null;
    if (q.phrase && !recall) {
      done.current = false;
      msg(
        "No clear phrase to compare yet. Sing the phrase and finish again, or cancel the round.",
      );
      return;
    }
    const correct = recall
      ? recall.absolute === 100
      : (evaluation?.correct ?? answer === q.answer);
    const label = q.vocal ? note(q.target, s.tuning, s.flats).name : q.answer;
    const detail = recall
      ? "Phrase recall " +
        recall.absolute +
        "% · relative intervals " +
        (recall.relative === null
          ? "insufficient evidence"
          : recall.relative + "%")
      : q.vocal
        ? "Target " +
          label +
          " · heard " +
          note(midi!, s.tuning, s.flats).name +
          " · " +
          evaluation!.cents +
          " cents from its nearest note" +
          (kind === "Sing an interval"
            ? " · requested " +
              (q.target - q.start) +
              " semitones, heard " +
              (Math.round(midi!) - q.start)
            : "")
        : "Answer " + answer + " · expected " + label;
    const end = performance.now(),
      begin = Math.max(from.current, end - (q.phrase ? 30000 : 2500));
    const targets = q.phrase ?? [q.target],
      duration = (end - begin) / 1000 / targets.length;
    const id =
      take.current?.finish(
        begin,
        end,
        {
          resultId: round.current + "-" + attempt.current,
          title: kind,
          exercise: "Musicianship",
        },
        targets.map((m, i) => ({
          pitch: note(m, s.tuning),
          startTime: i * duration,
          duration,
        })),
      ) ?? null;
    take.current = null;
    setClip(id);
    const saveResult = (
      judgment: string,
      confidence: string,
      effort: string,
    ) => {
      const saved = recordActivity({
        kind,
        topic: q.topic,
        correct,
        assistance: q.vocal ? guidance : "Listening",
        level,
        conditions: {
          tuning: s.tuning,
          clarity: s.confidence,
          tolerance: s.tolerance,
          low: s.low,
          high: s.high,
        },
        effort: effort === "Unreported" ? null : effort,
        selfEvaluation: judgment === "Unreported" ? null : judgment,
        phrase:
          q.phrase && recall
            ? {
                target: q.phrase,
                heard: sung.map((n) => n.midi),
                exactPct: recall.absolute,
                relativePct: recall.relative,
              }
            : undefined,
        detail:
          detail +
          (judgment === "Unreported" ? "" : " · self-evaluation " + judgment),
        round: round.current,
        tryNumber: attempt.current,
        cents: evaluation?.cents ?? null,
        target: q.target,
        heard: midi,
        confidence: confidence === "Unreported" ? null : confidence,
        sessionId: sessionId ?? null,
        clip: id,
      });
      msg(
        (correct ? "Matched. " : "Try listening once more. ") +
          detail +
          (saved ? "" : " · Saved for this visit only."),
      );
      setPhase("result");
      onDone?.(detail);
      pending.current = null;
    };
    if (reflection) {
      pending.current = saveResult;
      setPhase("reflect");
    } else saveResult("Unreported", confidence, effort);
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    if (phase !== "answer" || !q?.vocal) return;
    const hold = new StableHold();
    function observe(o: PitchObservation) {
      const m =
        o.hz && o.time >= audio.gatedUntil && o.clarity >= s.confidence
          ? pitch(o.hz, s.tuning)
          : null;
      if (guidance === "Full guidance") setLive(m);
      if (q?.phrase) {
        observations.current.push({ ...o, hz: m === null ? null : o.hz });
        while (
          observations.current.length &&
          observations.current[0].time < o.time - 30000
        )
          observations.current.shift();
        return;
      }
      const heard = hold.push(o.time, m, 0.4);
      if (heard !== null) finishRef.current(null, heard);
    }
    audio.listeners.add(observe);
    return () => {
      audio.listeners.delete(observe);
    };
  }, [audio, s.confidence, s.tuning, q, phase, guidance]);
  useEffect(() => {
    if (phase === "answer" && q?.vocal && audio.state !== "active") {
      take.current?.cancel();
      take.current = null;
      setPhase("idle");
      msg("Microphone stopped. Start a new round when ready.");
    }
  }, [phase, q, audio.state]);
  const busy =
    phase === "reference" || phase === "answer" || phase === "reflect";
  return (
    <section className="panel music-panel">
      <h2>Musical ear practice</h2>
      <p>
        Listen for a relationship. Singing rounds wait for a steady response
        after the reference fades.
      </p>
      <div className="music-fields">
        <Choice
          label="Exercise"
          value={kind}
          options={drills.filter((x) => !listeningOnly || x.startsWith("Hear"))}
          onChange={(v) => {
            cancel();
            setKind(v);
            setLevel(suggestedLevel(readActivity(), v, guidance));
          }}
        />
        <label>
          Difficulty
          <select
            value={level}
            onChange={(e) => {
              cancel();
              setLevel(e.target.value as Level);
            }}
          >
            {levels.map((v, i) => (
              <option key={v} value={v}>
                {kind === "Hear an interval"
                  ? v
                  : ["Foundation", "Practice", "Extended"][i]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!kind.startsWith("Hear") && (
        <label>
          Vocal assistance
          <select
            value={guidance}
            disabled={busy}
            onChange={(e) => {
              const value = e.target.value as typeof guidance;
              guide(value);
              setLevel(suggestedLevel(readActivity(), kind, value));
            }}
          >
            {[
              "Musical context",
              "Full guidance",
              "Reference only",
              "Blind attempt",
            ].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={reflection}
          disabled={busy}
          onChange={(e) => reflect(e.target.checked)}
        />{" "}
        Let me judge my answer before revealing the result
      </label>
      {phase === "reflect" && (
        <div className="music-callout">
          <Choice
            label="How did it sound?"
            value={judgment}
            options={[
              "Unreported",
              "I think I matched",
              "I noticed a mistake",
              "I could not tell",
            ]}
            onChange={judge}
          />
          <Choice
            label="Confidence in my judgment"
            value={confidence}
            options={["Unreported", "Guessing", "Fairly sure", "Confident"]}
            onChange={conf}
          />
          {q?.vocal && (
            <Choice
              label="Vocal effort"
              value={effort}
              options={["Unreported", "Easy", "Some effort", "Too difficult"]}
              onChange={setEffort}
            />
          )}
          {clip && <TakePlayback id={clip} audio={audio} volume={s.volume} />}
          <button
            className="soft"
            onClick={() => pending.current?.(judgment, confidence, effort)}
          >
            Reveal result
          </button>
        </div>
      )}
      {q && phase !== "idle" && (
        <div className="music-callout">
          <h3>
            {q.vocal && guidance === "Blind attempt" && phase === "reference"
              ? "Hear the musical reference"
              : q.prompt}
          </h3>
          {q.vocal && guidance === "Full guidance" && (
            <>
              <b>
                Target ·{" "}
                {(q.phrase ?? [q.target])
                  .map((n) => note(n, s.tuning, s.flats).name)
                  .join(" → ")}
              </b>
              {phase === "answer" && (
                <p>
                  Live input ·{" "}
                  {live === null
                    ? "Listening"
                    : note(live, s.tuning, s.flats).name}
                </p>
              )}
              <Keyboard
                disabled={phase !== "answer"}
                base={12 * Math.floor(q.target / 12)}
                selected={(q.phrase ?? [q.target]).map((n) => n % 12)}
                live={phase === "answer" ? live : null}
                play={(m) => {
                  if (phase === "answer")
                    void player.play([{ pitches: [m], seconds: 0.75 }]);
                }}
              />
            </>
          )}
          <p role="status">
            {phase === "reference"
              ? "Listen…"
              : phase === "answer"
                ? q.phrase
                  ? "Your turn. Sing the phrase, then choose Finish phrase."
                  : q.vocal
                    ? "Your turn. Hold your answer briefly."
                    : "Choose what you heard."
                : "Round complete"}
          </p>
        </div>
      )}
      {phase === "answer" && !q?.vocal && (
        <>
          <Choice
            label="My confidence"
            value={confidence}
            options={["Unreported", "Guessing", "Fairly sure", "Confident"]}
            onChange={conf}
          />
          <div className="music-chips">
            {q?.choices.map((a) => (
              <button className="soft" key={a} onClick={() => finish(a, null)}>
                {a}
              </button>
            ))}
          </div>
        </>
      )}
      {q?.phrase && phase === "answer" && (
        <button className="primary" onClick={() => finish(null, null)}>
          Finish phrase
        </button>
      )}
      {(message || player.error) && (
        <p role="status">{message || player.error}</p>
      )}
      <div className="report-actions">
        {busy ? (
          <button className="soft" onClick={cancel}>
            <Square />
            Cancel round
          </button>
        ) : (
          <button className="primary" onClick={() => void start()}>
            <Play />
            {phase === "result" ? "Next round" : "Start round"}
          </button>
        )}
        {phase === "result" && (
          <button className="soft" onClick={() => void start(true)}>
            Try same round again
          </button>
        )}
      </div>
      {phase === "result" && q?.vocal && s.saveAudio && (
        <TakePlayback id={clip} audio={audio} volume={s.volume} />
      )}
    </section>
  );
}
