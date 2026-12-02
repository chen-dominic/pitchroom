import { useRef, useEffect, useState, type ReactNode } from "react";
import { Crosshair } from "lucide-react";
import type { StudioAudio } from "../audio/input";
import type { Settings } from "../core/store";
import { note, pitch } from "../core/music";
export function Tuner({
  audio,
  s,
  title = "Pitch meter",
  paused,
  children,
}: {
  audio: StudioAudio;
  s: Settings;
  title?: string;
  paused?: string;
  children?: ReactNode;
}) {
  const [hz, setHz] = useState<number | null>(null),
    nearest = useRef<number | null>(null);
  useEffect(() => {
    if (paused) {
      nearest.current = null;
      setHz(null);
      return;
    }
    let last = 0;
    function update(o: { time: number; hz: number | null }) {
      if (o.time - last > 70 || !o.hz) {
        last = o.time;
        const value = o.hz ? pitch(o.hz, s.tuning) : null;
        if (value === null) nearest.current = null;
        else if (
          nearest.current === null ||
          Math.abs(value - nearest.current) > 0.55
        )
          nearest.current = Math.round(value);
        setHz(o.hz);
      }
    }
    audio.listeners.add(update);
    return () => {
      audio.listeners.delete(update);
    };
  }, [audio, s.tuning, paused]);
  const m = !paused && hz ? pitch(hz, s.tuning) : null,
    cents =
      m === null
        ? null
        : Math.round((m - (nearest.current ?? Math.round(m))) * 100);
  return (
    <section className="panel tuner" aria-label={title}>
      <div className="section-title">
        <Crosshair size={18} /> {title}
      </div>
      <div className="note-display">
        <span>
          {m === null
            ? "—"
            : note(nearest.current ?? m, s.tuning, s.flats).name}
        </span>
        <small>
          {paused || (hz ? hz.toFixed(1) + " Hz" : "Waiting for a note")}
        </small>
      </div>
      <PitchScale cents={cents} />
      {children}
    </section>
  );
}

export function PitchScale({
  cents,
  span = 50,
  bandCents,
}: {
  cents: number | null;
  span?: number;
  bandCents?: number;
}) {
  return (
    <>
      {" "}
      <div className="scale">
        <div
          className="sweet"
          style={
            bandCents === undefined
              ? undefined
              : {
                  left: 50 - (50 * bandCents) / span + "%",
                  right: 50 - (50 * bandCents) / span + "%",
                }
          }
        />
        {cents !== null && (
          <i
            style={{
              left: Math.max(0, Math.min(100, 50 + (50 * cents) / span)) + "%",
            }}
          />
        )}
      </div>
      <div className="scale-labels">
        <span>♭ Flat</span>
        <span>{cents === null ? "—" : (cents > 0 ? "+" : "") + cents} ¢</span>
        <span>Sharp ♯</span>
      </div>
    </>
  );
}
