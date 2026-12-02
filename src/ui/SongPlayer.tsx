import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Play,
  Square,
  Mic,
  Music2,
  Plus,
  Minus,
  ChevronLeft,
} from "lucide-react";
import type { StudioAudio } from "../audio/input";
import { note, type PitchObservation } from "../core/music";
import type { Settings } from "../core/store";
import {
  timeline,
  transposeOptions,
  shiftLabel,
  secondsLabel,
  type Step,
  type Song,
} from "../songs/song";
import {
  SongScorer,
  RESPONSE_TAIL_SECONDS,
  type SongResult,
} from "../songs/scoring";

import { TakePlayback } from "./TakePlayback";
import { MelodyEvidence } from "./MelodyEvidence";
import { Tuner } from "./Tuner";
import { PhraseMap } from "./PhraseMap";

interface Run {
  type: "preview" | "guided" | "test";
  start: number;
  duration: number;
  steps: Step[];
  first: number;
  scorer?: SongScorer;
}
type Review = { type: "guided" } | { type: "test"; result: SongResult };

export function SongPlayer({
  song,
  back,
  audio,
  s,
  onResult,
  fitOnOpen = false,
  initialShift,
}: {
  song: Song;
  back: () => void;
  audio: StudioAudio;
  s: Settings;
  fitOnOpen?: boolean;
  initialShift?: number;
  onResult: (r: SongResult) => void;
}) {
  const [clipId, setClipId] = useState<string | null>();
  const [shift, transpose] = useState(
    () =>
      initialShift ??
      (fitOnOpen ? transposeOptions(song, s.low, s.high).best : 0),
  );
  const [run, setRun] = useState<Run | null>(null),
    [pending, setPending] = useState(false),
    [time, clock] = useState(0);
  const [message, notify] = useState(""),
    [review, setReview] = useState<Review | null>(null);

  const steps = useMemo(
    () => timeline(song, shift, s.tuning, s.flats),
    [song, shift, s.tuning, s.flats],
  );
  const fit = useMemo(
    () => transposeOptions(song, s.low, s.high),
    [song, s.low, s.high],
  );
  const duration = steps.at(-1)!.startTime + steps.at(-1)!.duration;
  const generation = useRef(0),
    ownsMicrophone = useRef(false),
    requesting = useRef(false),
    strip = useRef<HTMLDivElement>(null);
  const invalidate = useCallback(() => {
    generation.current++;
    if (requesting.current && audio.state === "requesting") audio.stop();
    requesting.current = false;
    audio.stopReference();
  }, [audio]);
  const stop = useCallback(() => {
    invalidate();
    setRun(null);
    setPending(false);
    clock(0);
  }, [invalidate]);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      invalidate();
      if (ownsMicrophone.current) audio.stop();
    };
  }, [audio, stop, invalidate]);
  useEffect(() => {
    if (run && run.type !== "preview" && audio.state !== "active") {
      stop();
      notify("Microphone stopped. Start a new sing-through when ready.");
    }
  }, [audio.state, run, stop]);
  function changeShift(value: number) {
    stop();
    transpose(value);
    setReview(null);
    notify("");
  }
  async function enableVoice() {
    if (audio.state === "active") return true;
    const id = generation.current;
    requesting.current = true;
    const ready = await audio.start(s.device);
    if (id !== generation.current) return false;
    requesting.current = false;
    if (ready) ownsMicrophone.current = true;
    return ready;
  }
  async function start(type: Run["type"], index?: number) {
    stop();
    setReview(null);
    notify("");
    setPending(true);
    const id = generation.current;
    const sequence =
      index === undefined ? steps : [{ ...steps[index], startTime: 0 }];
    const length = index === undefined ? duration : sequence[0].duration;
    try {
      let startMs: number;
      if (type !== "preview") {
        if (!(await enableVoice()) || id !== generation.current) {
          if (id === generation.current) setPending(false);
          return;
        }
        // Schedule all three clicks on the audio clock, including the first beat.
        const beats = [0, 1, 2].map((startTime) => ({
          pitch: note(87),
          startTime,
          duration: 0.065,
        }));
        const countIn = beats.length;
        const track =
          type === "guided"
            ? [
                ...beats,
                ...sequence.map((step) => ({
                  ...step,
                  startTime: countIn + step.startTime,
                })),
              ]
            : beats;
        const firstBeat = await audio.playPhrase(
          track,
          s.volume * (type === "guided" ? 1 : 0.7),
        );
        if (id !== generation.current) return;
        if (firstBeat === null) {
          setPending(false);
          return;
        }
        startMs = firstBeat + countIn * 1000;
      } else {
        const t = await audio.playPhrase(sequence, s.volume);
        if (id !== generation.current) return;
        if (t === null) {
          setPending(false);
          return;
        }
        startMs = t;
      }
      clock((performance.now() - startMs) / 1000);
      setRun({
        type,
        start: startMs,
        duration: length,
        steps: sequence,
        first: index ?? 0,
        scorer:
          type === "test"
            ? new SongScorer(
                sequence,
                startMs,
                s.tuning,
                s.tolerance,
                s.confidence,
              )
            : undefined,
      });
      setPending(false);
    } catch {
      if (id === generation.current) {
        stop();
        notify("Could not start audio. Check your audio device and try again.");
      }
    }
  }
  useEffect(() => {
    if (!run) return;
    const take =
      run.type !== "preview" && s.saveAudio
        ? audio.capture(
            run.start,
            run.duration + (run.scorer ? RESPONSE_TAIL_SECONDS : 0),
          )
        : null;
    const finishRecording = (
      resultId: string,
      exercise: string,
      responseDelayMs = 0,
    ) => {
      setClipId(
        s.saveAudio
          ? (take?.finish(
              run.start,
              run.start +
                (run.duration + (run.scorer ? RESPONSE_TAIL_SECONDS : 0)) *
                  1000,
              {
                resultId,
                title: song.title + " · " + song.section,
                exercise,
                responseDelayMs,
              },
              run.steps,
            ) ?? null)
          : undefined,
      );
    };
    const id = generation.current;
    const observe = (o: PitchObservation) => {
      if (id === generation.current) run.scorer?.observe(o);
    };
    if (run.scorer) audio.listeners.add(observe);
    let frame = 0,
      last = -Infinity;
    const tick = (now: number) => {
      if (id !== generation.current) return;
      const elapsed = (now - run.start) / 1000;
      if (elapsed >= run.duration + (run.scorer ? RESPONSE_TAIL_SECONDS : 0)) {
        if (run.scorer) {
          const summary = run.scorer.finish();
          if (summary && audio.state === "active") {
            const saved = {
              ...summary,
              melodyComparison: run.scorer.compareMelody(),
              id: crypto.randomUUID(),
              date: Date.now(),
              title: song.title,
              section: song.section,
              shift,
              tuning: s.tuning,
              tolerance: s.tolerance,
            };
            finishRecording(
              saved.id,
              "Song sing-through",
              saved.responseDelayMs,
            );
            setReview({ type: "test", result: saved });
            onResult(saved);
          } else
            notify(
              "No voiced notes detected. Listen to the phrase and try again.",
            );
        } else if (run.type === "guided" && audio.state === "active") {
          finishRecording(crypto.randomUUID(), "Song sing-along");
          setReview({ type: "guided" });
        }
        setRun(null);
        clock(0);
        return;
      }
      if (now - last >= 50) {
        clock(elapsed);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      audio.listeners.delete(observe);
      take?.cancel();
    };
  }, [run, audio, onResult, s.tuning, s.tolerance, s.saveAudio, shift, song]);
  const position =
    run && time >= 0
      ? run.steps.findIndex(
          (e) => time >= e.startTime && time < e.startTime + e.duration,
        )
      : -1;
  const active = run && position >= 0 ? run.first + position : -1;
  useEffect(() => {
    const container = strip.current,
      key = container?.children[active] as HTMLElement | undefined;
    if (container && key) {
      const offset = key.offsetLeft;
      if (
        offset < container.scrollLeft ||
        offset + key.offsetWidth > container.scrollLeft + container.clientWidth
      )
        container.scrollLeft = offset - container.clientWidth * 0.25;
    }
  }, [active]);
  const reviewing = !!review;
  const result = review?.type === "test" ? review.result : null;
  const singing = !!run && run.type !== "preview";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [reviewing]);
  const sumNotes = steps.filter((e) => e.pitch).length;
  const range = (bottom: number, top: number) =>
    note(bottom, s.tuning, s.flats).name +
    "–" +
    note(top, s.tuning, s.flats).name;
  const waitingForMic = audio.state === "requesting";
  const disabled = !!run || pending || waitingForMic;
  let tunerStatus: string | undefined;
  if (waitingForMic) tunerStatus = "Requesting microphone…";
  else if (audio.state !== "active") tunerStatus = "Microphone off";
  else if (run?.type === "preview") tunerStatus = "Paused during playback";
  else if (singing && time < 0) tunerStatus = "Waiting for the count-in";
  else if (run?.type === "guided") tunerStatus = "Paused while the guide plays";

  const leave = (
    <button className="text-button back-library" onClick={back}>
      <ChevronLeft size={16} />
      Song library
    </button>
  );
  if (review)
    return (
      <>
        {leave}
        <div className="page-heading">
          <div>
            <h1 tabIndex={-1} ref={heading}>
              {result ? "Your take" : "Sing-along complete"}
            </h1>
            <p>
              {song.title} · {song.section}
            </p>
          </div>
        </div>
        <section className="panel stats take-review">
          {result && (
            <div className="score-summary">
              <strong>{result.score}%</strong>
              <div>
                <h2>In tune</h2>
                <p>
                  Voice detected for {result.coverage}% of the phrase’s note
                  time.
                  {result.scoringVersion && (
                    <>
                      {result.responseDelayMs
                        ? " Allowed " +
                          result.responseDelayMs +
                          " ms of response delay (" +
                          result.rawScore +
                          "% at original timing)."
                        : " No response adjustment needed."}
                    </>
                  )}
                </p>
              </div>
            </div>
          )}
          <MelodyEvidence value={result?.melodyComparison} />
          {review.type === "guided" && !s.saveAudio && (
            <p>
              Recording is off. You can enable it in Settings to hear your next
              take.
            </p>
          )}
          <TakePlayback id={clipId} audio={audio} volume={s.volume} />
          {result && (
            <>
              <h2>Note by note</h2>
              <div className="phrase-strip">
                {result.notes.map((n, i) => (
                  <div key={i}>
                    <b>{n.name}</b>
                    <span>{n.score}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="report-actions">
            <button className="primary" onClick={() => void start(review.type)}>
              <Mic size={16} />
              Try again
            </button>
            <button className="soft" onClick={() => setReview(null)}>
              Review phrase
            </button>
          </div>
        </section>
      </>
    );
  return (
    <>
      {leave}
      <div className="page-heading">
        <div>
          <h1 tabIndex={-1} ref={heading}>
            {song.title}
          </h1>
          <p>
            {song.section} · {sumNotes} notes · {secondsLabel(duration)}
          </p>
        </div>
      </div>
      <section className="panel stats song-player">
        <div className="song-monitor">
          <div className="song-stage">
            <small>
              {singing
                ? time < 0
                  ? "Get ready"
                  : run?.type === "guided"
                    ? "Sing with the guide"
                    : "Target note"
                : run
                  ? "Listening"
                  : "Phrase preview"}
            </small>
            <strong>
              {run && time < 0
                ? singing
                  ? Math.min(3, Math.ceil(-time))
                  : "…"
                : active >= 0
                  ? (steps[active].pitch?.name ?? "Rest")
                  : steps.find((e) => e.pitch)?.pitch?.name}
            </strong>
            <span>
              {active >= 0
                ? [steps[active].syllable, secondsLabel(steps[active].duration)]
                    .filter(Boolean)
                    .join(" · ")
                : singing
                  ? "Follow the highlighted notes"
                  : "Select any note below to hear its duration."}
            </span>
            <PhraseMap
              steps={steps}
              duration={duration}
              time={run ? steps[run.first].startTime + Math.max(0, time) : null}
            />
            <progress
              max={run?.duration ?? duration}
              value={Math.max(0, time)}
              aria-label="Phrase position"
            />
          </div>
          <Tuner audio={audio} s={s} title="Your voice" paused={tunerStatus}>
            {audio.state !== "active" && !run && !pending && (
              <button
                className="soft tuner-switch"
                onClick={() => (waitingForMic ? stop() : void enableVoice())}
              >
                <Mic size={14} />
                {waitingForMic ? "Cancel request" : "Enable tuner"}
              </button>
            )}
          </Tuner>
        </div>
        <div className="phrase-strip" ref={strip} aria-label="Phrase notes">
          {steps.map((e, i) => (
            <button
              className={i === active ? "sounding" : ""}
              aria-current={i === active ? "step" : undefined}
              key={i}
              disabled={singing || pending || waitingForMic || !e.pitch}
              aria-label={
                "Preview event " +
                (i + 1) +
                ", " +
                (e.pitch?.name ?? "rest") +
                ", " +
                secondsLabel(e.duration)
              }
              onClick={() => void start("preview", i)}
            >
              <strong>{e.pitch?.name ?? "Rest"}</strong>
              <span>{secondsLabel(e.duration)}</span>
              {e.syllable && <small>{e.syllable}</small>}
            </button>
          ))}
        </div>
        <div className="report-actions">
          <button
            className="soft"
            disabled={disabled}
            onClick={() => void start("preview")}
          >
            <Play size={16} />
            Play phrase
          </button>
          <button
            className="soft"
            disabled={disabled}
            onClick={() => void start("guided")}
          >
            <Music2 size={16} />
            Sing with notes
          </button>
          <button
            className="primary"
            disabled={disabled}
            onClick={() => void start("test")}
          >
            <Mic size={16} />
            Test myself
          </button>
          {(run || pending) && (
            <button className="soft" onClick={stop}>
              <Square size={14} />
              Stop
            </button>
          )}
        </div>
        <p>
          Sing with the guide after three ticks, or choose{" "}
          <strong>Test myself</strong> for a solo score. Headphones help keep
          the guide out of your recording.
        </p>
        <details className="key-controls">
          <summary>
            Adjust key{" "}
            <span>
              {shift === 0 ? "Original key" : shiftLabel(shift) + " semitones"}
            </span>
          </summary>
          <div className="key-options">
            <div className="key-stepper">
              <button
                className="icon-button"
                aria-label="Lower by one semitone"
                disabled={disabled || shift <= fit.min}
                onClick={() => changeShift(shift - 1)}
              >
                <Minus size={16} />
              </button>
              <output>{shiftLabel(shift)}</output>
              <button
                className="icon-button"
                aria-label="Raise by one semitone"
                disabled={disabled || shift >= fit.max}
                onClick={() => changeShift(shift + 1)}
              >
                <Plus size={16} />
              </button>
            </div>
            <button
              className="soft"
              disabled={disabled || shift === fit.best}
              onClick={() => changeShift(fit.best)}
            >
              Fit to my range ({shiftLabel(fit.best)})
            </button>
          </div>
          <p>
            Phrase {range(fit.bottom + shift, fit.top + shift)} · Your range{" "}
            {range(s.low, s.high)}
            {fit.fullFit ? "" : ". This phrase is wider than your range."}
          </p>
        </details>
        {message && <p role="status">{message}</p>}
      </section>
    </>
  );
}
