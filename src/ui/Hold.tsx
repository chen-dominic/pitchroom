import { useEffect, useState } from "react";
import { TakePlayback } from "./TakePlayback";
import { Timer } from "lucide-react";
import { HoldCapture, holdMs, signed, type HoldTake } from "../core/holds";
import { note, type PitchObservation } from "../core/music";
import type { Settings } from "../core/store";
import type { StudioAudio } from "../audio/input";

export function Hold({
  audio,
  target,
  settings,
  onTake,
}: {
  audio: StudioAudio;
  target: number;
  settings: Settings;
  onTake: (t: HoldTake) => void;
}) {
  const [armed, setArmed] = useState(false);
  const [clipId, setClipId] = useState<string | null>();
  const [elapsed, setElapsed] = useState(0);
  const [message, setMessage] = useState("");
  const [latest, setLatest] = useState<HoldTake | null>(null);
  const active = audio.state === "active";
  useEffect(() => {
    if (!armed) return;
    if (!active) {
      setArmed(false);
      setMessage("Microphone stopped. Enable it to try again.");
      return;
    }
    const take = settings.saveAudio
      ? audio.capture(performance.now(), 4)
      : null;
    const capture = new HoldCapture(target, settings);
    let finished = false;
    const listen = (o: PitchObservation) => {
      if (finished) return;
      const result = capture.push(o);
      setElapsed(Math.floor(capture.duration / 100) * 100);
      if (result) {
        finished = true;
        const duration = result.durationMs / 1000;
        setClipId(
          settings.saveAudio
            ? (take?.finish(
                o.time - result.durationMs,
                o.time,
                {
                  resultId: result.id,
                  title: note(target, settings.tuning, settings.flats).name,
                  exercise: "Three-second hold",
                },
                [
                  {
                    pitch: note(target, settings.tuning),
                    startTime: 0,
                    duration,
                  },
                ],
              ) ?? null)
            : undefined,
        );
        onTake(result);
        setLatest(result);
        setArmed(false);
        setMessage("Take complete. Review it in Progress.");
      }
    };
    const timeout = window.setTimeout(() => {
      finished = true;
      setArmed(false);
      setMessage("Try again with one continuous three-second note.");
    }, 20000);
    audio.listeners.add(listen);
    return () => {
      audio.listeners.delete(listen);
      clearTimeout(timeout);
      take?.cancel();
    };
  }, [armed, active, target, settings, onTake, audio]);
  function toggle() {
    setMessage(armed ? "Take cancelled." : "");
    setElapsed(0);
    setLatest(null);
    setArmed(!armed);
  }
  return (
    <section className="panel stats hold-panel">
      <div className="keyboard-title">
        <div>
          <h2 className="section-title">
            <Timer size={18} /> Three-second hold
          </h2>
          <p>
            {active
              ? "Play your target on the keyboard, then measure one steady note."
              : "Enable the microphone to measure how your pitch changes through a note."}
          </p>
        </div>
        <button className="soft" disabled={!active} onClick={toggle}>
          {armed
            ? "Cancel take"
            : "Measure " + note(target, settings.tuning, settings.flats).name}
        </button>
      </div>
      {armed && (
        <div className="hold-meter">
          <progress
            value={elapsed}
            max={holdMs}
            aria-label="Continuous voiced duration"
          />
          <span>
            {elapsed
              ? (elapsed / 1000).toFixed(1) + " / 3.0 s"
              : "Sing when ready"}
          </span>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {latest && (
        <>
          <TakePlayback id={clipId} audio={audio} volume={settings.volume} />
          <dl className="take-details">
            <div>
              <dt>Starting pitch</dt>
              <dd>{signed(latest.onset)}</dd>
            </div>
            <div>
              <dt>End drift</dt>
              <dd>{signed(latest.drift)}</dd>
            </div>
            <div>
              <dt>Pitch spread</dt>
              <dd>{Math.round(latest.spread)} ¢</dd>
            </div>
            <div>
              <dt>In tune</dt>
              <dd>{Math.round(latest.inTune)}%</dd>
            </div>
          </dl>
          <p>
            {Math.abs(latest.onset) > latest.tolerance
              ? "Replay the target and aim to land on it from the first vowel."
              : Math.abs(latest.drift) > latest.tolerance
                ? "Repeat the same note and listen for the pitch " +
                  (latest.drift < 0 ? "falling" : "rising") +
                  " near the end."
                : "Repeat once more and compare how consistently you land on the target."}
          </p>
        </>
      )}
    </section>
  );
}
