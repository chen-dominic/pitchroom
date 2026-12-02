import { useEffect, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import type { PitchObservation } from "../core/music";
import type { Settings } from "../core/store";
import { RangeHold, countIn, countNumber } from "../training/voice";
import { rules } from "../assessment/measure";
import { modes, type Session } from "../assessment/session";

export function RangeStart({
  audio,
  settings,
  quick = false,
  create,
}: {
  audio: StudioAudio;
  settings: Settings;
  quick?: boolean;
  create: (s: Session) => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, say] = useState(""),
    [progress, setProgress] = useState(0);
  const generation = useRef(0),
    frame = useRef(0),
    ownsMic = useRef(false),
    listener = useRef<((o: PitchObservation) => void) | null>(null);
  const cleanup = useRef(() => {});
  useEffect(() => {
    function stop() {
      generation.current++;
      cancelAnimationFrame(frame.current);
      if (listener.current) audio.listeners.delete(listener.current);
      listener.current = null;
      audio.stopReference();
      if (ownsMic.current) {
        ownsMic.current = false;
        audio.stop();
      }
    }
    cleanup.current = stop;
    function hide() {
      if (document.hidden) {
        stop();
        setBusy(false);
        say("Paused. Start again when you’re ready.");
      }
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [audio]);
  async function listen() {
    const ticket = ++generation.current;
    setBusy(true);
    setProgress(0);
    say("Getting the microphone ready…");
    const end = (text: string) => {
      cleanup.current();
      setBusy(false);
      say(text);
    };
    try {
      if (audio.state !== "active") {
        ownsMic.current = true;
        const ok = await audio.start(settings.device);
        if (ticket !== generation.current) return;
        if (!ok) {
          end(
            audio.error ||
              "The microphone is unavailable. Try again when it’s ready.",
          );
          return;
        }
      }
      const cue = await countIn(audio, settings.volume);
      if (ticket !== generation.current) return;
      if (cue === null) {
        end("The count-in stopped. Try again when you’re ready.");
        return;
      }
      const hold = new RangeHold(settings.tuning, settings.confidence);
      listener.current = (o) => {
        if (o.time < cue || ticket !== generation.current) return;
        const heard = hold.observe(o);
        setProgress(hold.progress);
        if (heard === null) return;
        const center = Math.round(heard);
        if (center < 36 || center > 84) {
          end("Try a comfortable hum a little closer to your speaking pitch.");
          return;
        }
        cleanup.current();
        create({
          v: 1,
          id: crypto.randomUUID(),
          date: Date.now(),
          mode: quick ? modes[3] : modes[0],
          guidedRange: true,
          plan: [{ midi: center, direction: "Starting note" }],
          cursor: 0,
          status: "open",
          skips: [],
          attempts: [],
          journal: "",
          conditions: {
            vowel: "Oo",
            volume: "Normal comfortable",
            other: "",
            output: "Unspecified",
            distanceCm: null,
          },
          config: {
            durationMs: 2000,
            tuning: settings.tuning,
            tolerance: settings.tolerance,
            confidence: settings.confidence,
          },
          detector: { ...rules },
          saveAudio: settings.saveAudio,
          saveTrace: false,
          glide: false,
        });
      };
      audio.listeners.add(listener.current);
      const tick = (now: number) => {
        if (ticket !== generation.current) return;
        if (audio.state !== "active") {
          end("The microphone stopped. Try again when it’s ready.");
          return;
        }
        if (now > cue + 10000) {
          end(
            "I couldn’t pick up a steady hum. Try again and hold one easy note.",
          );
          return;
        }
        say(
          now < cue
            ? "Hum in " + countNumber((cue - now) / 1000)
            : "Hum now and hold it steady",
        );
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } catch {
      if (ticket === generation.current)
        end("Couldn’t start the audio. Check your microphone and try again.");
    }
  }
  return (
    <section className="panel stats lab-panel">
      <h2>Start with a comfortable hum</h2>
      <p>
        After three ticks, hum any easy note for a second. We’ll use it to
        choose the first note for you.
      </p>
      {message && (
        <p className="lab-cue" role="status">
          {message}
        </p>
      )}
      {busy ? (
        <>
          <progress aria-label="Steady hum" value={progress} max={1} />
          <button
            className="soft"
            onClick={() => {
              cleanup.current();
              setBusy(false);
              say("");
            }}
          >
            Cancel
          </button>
        </>
      ) : (
        <button className="primary" onClick={() => void listen()}>
          Listen to my hum
        </button>
      )}
    </section>
  );
}
