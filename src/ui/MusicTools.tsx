import { useCallback, useEffect, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import type { HarmonyEvent } from "../audio/harmony";
import type { Settings } from "../core/store";
import { pitch, note } from "../core/music";
import { pc, pitchName } from "../theory/music";
export interface StudioProps {
  audio: StudioAudio;
  s: Settings;
}
export function useTransport({ audio, s }: StudioProps) {
  const generation = useRef(0),
    [start, setStart] = useState<number | null>(null),
    [error, setError] = useState("");
  const stop = useCallback(() => {
    generation.current++;
    audio.stopReference();
    setStart(null);
  }, [audio]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [stop]);
  async function play(
    events: HarmonyEvent[],
    options: {
      volume?: number;
      beatSeconds?: number;
      livePitch?: boolean;
      quietResponses?: boolean;
      plucked?: boolean;
    } = {},
  ) {
    const id = ++generation.current;
    setError("");
    setStart(null);
    try {
      const t = await audio.playHarmony(
        events,
        s.tuning,
        options.volume ?? s.volume,
        {
          ...options,
          ended: () => {
            if (id === generation.current) setStart(null);
          },
        },
      );
      if (id !== generation.current) return null;
      setStart(t);
      return t;
    } catch {
      if (id === generation.current)
        setError(
          "Playback could not start. Check your audio output and try again.",
        );
      return null;
    }
  }
  return { start, play, stop, error };
}
export function useInput({ audio, s }: StudioProps) {
  const [midi, setMidi] = useState<number | null>(null),
    owned = useRef(false);
  useEffect(() => {
    function listen(o: { time: number; hz: number | null; clarity: number }) {
      setMidi(
        o.hz && o.time >= audio.gatedUntil && o.clarity >= s.confidence
          ? pitch(o.hz, s.tuning)
          : null,
      );
    }
    audio.listeners.add(listen);
    return () => {
      audio.listeners.delete(listen);
      if (owned.current) audio.stop();
    };
  }, [audio, s.confidence, s.tuning]);
  async function enable() {
    if (audio.state === "active") return true;
    owned.current = true;
    return audio.start(s.device);
  }
  return { midi, enable };
}
export function Keyboard({
  base = 60,
  selected = [],
  live,
  play,
  labels,
  disabled = false,
}: {
  disabled?: boolean;
  base?: number;
  selected?: number[];
  live?: number | null;
  play: (m: number) => void;
  labels?: Map<number, string>;
}) {
  return (
    <div className="music-keys" aria-label="Reference keyboard">
      {Array.from({ length: 12 }, (_, i) => {
        const m = base + i,
          black = [1, 3, 6, 8, 10].includes(pc(m)),
          active = selected.includes(pc(m)),
          heard = live != null && pc(Math.round(live)) === pc(m);
        return (
          <button
            disabled={disabled}
            key={m}
            className={
              (black ? "accidental " : "") +
              (active ? "selected " : "") +
              (heard ? "heard" : "")
            }
            aria-label={
              "Hear " +
              note(m).name +
              (active ? ", selected chord or example tone" : "")
            }
            onClick={() => play(m)}
          >
            <span>{labels?.get(pc(m)) ?? pitchName(m)}</span>
            {active && <b>•</b>}
            {heard && <small>Mic</small>}
          </button>
        );
      })}
    </div>
  );
}
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="music-field">
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function Diagram({ frets }: { frets: number[] }) {
  const start = Math.max(1, Math.max(...frets) - 3);
  return (
    <svg
      className="chord-diagram"
      viewBox="0 0 104 110"
      role="img"
      aria-label={
        "G C E A frets " + frets.map((f) => (f < 0 ? "muted" : f)).join(", ")
      }
    >
      {Array.from({ length: 5 }, (_, i) => (
        <path
          key={i}
          d={"M22 " + (25 + i * 15) + "h60"}
          stroke="currentColor"
          strokeWidth={i === 0 && start === 1 ? 4 : 1}
        />
      ))}
      {start > 1 && (
        <text x="1" y="36">
          {start}
        </text>
      )}
      {frets.map((f, i) => (
        <g key={i}>
          <path d={"M" + (22 + i * 20) + " 25v60"} stroke="currentColor" />
          <text x={22 + i * 20} y="102" textAnchor="middle">
            {"GCEA"[i]}
          </text>
          {f < 1 ? (
            <text x={22 + i * 20} y="17" textAnchor="middle">
              {f < 0 ? "×" : "○"}
            </text>
          ) : (
            <circle
              cx={22 + i * 20}
              cy={32.5 + (f - start) * 15}
              r="5.5"
              fill="var(--action)"
            />
          )}
        </g>
      ))}
    </svg>
  );
}
