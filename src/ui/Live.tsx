import {
  useEffect,
  useState,
  useRef,
  useCallback,
  type ButtonHTMLAttributes,
} from "react";
import {
  AudioWaveform,
  Circle,
  Headphones,
  LockKeyhole,
  Mic,
  Music2,
  Piano as PianoIcon,
  Play,
  UnlockKeyhole,
} from "lucide-react";
import { StudioAudio } from "../audio/input";
import { Tuner } from "./Tuner";
import { note } from "../core/music";
import type { Settings } from "../core/store";
import { Chart } from "./Chart";
export type PlayTone = (midi: number, sustain?: boolean) => Promise<boolean>;
export function Live({
  audio,
  s,
  update,
  target,
  select,
  play,
}: {
  audio: StudioAudio;
  s: Settings;
  update: (s: Partial<Settings>) => void;
  target: number;
  select: (n: number) => void;
  play: PlayTone;
}) {
  const [locked, lock] = useState(false),
    [showExample, example] = useState(true);
  const active = audio.state === "active",
    sample = showExample && !active;
  const base = (s.octave + 1) * 12;
  const white = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
  const chosen = note(target, s.tuning, s.flats);
  const owner = useRef<{ note: number; input: string } | null>(null);
  const release = useCallback(() => {
    if (!owner.current) return;
    owner.current = null;
    audio.stopReference();
  }, [audio]);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) release();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", visibility);
      release();
    };
  }, [release]);
  function keyEvents(n: number): ButtonHTMLAttributes<HTMLButtonElement> {
    function press(input: string) {
      owner.current = { note: n, input };
      select(n);
      void play(n, true);
    }
    function end(input: string) {
      if (owner.current?.note === n && owner.current.input === input) release();
    }
    return {
      onPointerDown(e) {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        press(String(e.pointerId));
      },
      onPointerUp: (e) => end(String(e.pointerId)),
      onPointerCancel: (e) => end(String(e.pointerId)),
      onLostPointerCapture: (e) => end(String(e.pointerId)),
      onBlur: () => {
        if (owner.current?.note === n) release();
      },
      onKeyDown(e) {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (!e.repeat) press(e.key);
      },
      onKeyUp(e) {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          end(e.key);
        }
      },
      // Assistive technologies can activate a button with a click alone.
      onClick(e) {
        if (e.detail === 0) {
          select(n);
          void play(n);
        }
      },
    };
  }
  return (
    <>
      <div className="monitor-row">
        <section className="scope">
          <div className="scope-head">
            <h2>
              <AudioWaveform size={20} /> Pitch history
            </h2>
            <button aria-pressed={locked} onClick={() => lock(!locked)}>
              {locked ? <LockKeyhole /> : <UnlockKeyhole />}
              {locked ? "Locked" : "Auto-follow"}
            </button>
          </div>
          <div className="legend">
            <span>
              <i />
              Voice
            </span>
            <span>
              <b />
              Target · {chosen.name}
            </span>
          </div>
          <Chart
            audio={audio}
            tuning={s.tuning}
            target={target}
            locked={locked}
            example={sample}
            flats={s.flats}
          />
          <div className="scope-foot">
            <span>
              <Circle size={9} fill="currentColor" />
              {sample
                ? "Example trace"
                : active
                  ? "Live input"
                  : "Microphone off"}
            </span>
            {!active ? (
              <button onClick={() => example(!showExample)}>
                {sample ? "Hide example" : "View example"}
              </button>
            ) : (
              <span>12-second window</span>
            )}
          </div>
        </section>
        <Tuner audio={audio} s={s} />
      </div>
      <section className="panel keyboard">
        <div className="keyboard-title">
          <div>
            <h2>
              <PianoIcon size={20} /> Reference keyboard
            </h2>
            <p>Hold a key to hear it. Release to stop.</p>
          </div>
          <label className="compact">
            Octave{" "}
            <select
              value={s.octave}
              onChange={(e) => update({ octave: +e.target.value })}
            >
              {[2, 3, 4, 5].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="keybed">
          {white.map((v) => {
            const n = v + base;
            return (
              <div className="keyslot" key={v}>
                <button
                  aria-label={"Select " + note(n).name}
                  aria-pressed={n === target}
                  className={"white-key " + (n === target ? "selected" : "")}
                  {...keyEvents(n)}
                >
                  <span>{note(n).name}</span>
                </button>
                {[0, 2, 5, 7, 9].includes(v % 12) && (
                  <button
                    className={
                      "black-key " + (n + 1 === target ? "selected" : "")
                    }
                    aria-label={"Select " + note(n + 1, s.tuning, s.flats).name}
                    aria-pressed={n + 1 === target}
                    {...keyEvents(n + 1)}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="keyboard-footer">
          <div>
            <Music2 size={16} />
            <span>Target note</span>
            <strong>{chosen.name}</strong>
            <span className="mono">{chosen.frequency.toFixed(2)} Hz</span>
          </div>
          <button className="soft" onClick={() => void play(target)}>
            <Play size={14} /> Play reference
          </button>
        </div>
      </section>
      <aside className="tip">
        <Headphones size={19} />
        <span>
          Use headphones to keep reference tones out of your microphone.
        </span>
      </aside>
    </>
  );
}
export function MicButton({
  audio,
  device,
}: {
  audio: StudioAudio;
  device: string;
}) {
  const live = audio.state === "active",
    pending = audio.state === "requesting";
  return (
    <button
      className={"primary " + (live ? "running" : "")}
      onClick={() =>
        live || pending ? audio.stop() : void audio.start(device)
      }
    >
      <Mic size={17} />
      {live
        ? "Stop microphone"
        : pending
          ? "Cancel request"
          : "Enable microphone"}
    </button>
  );
}
