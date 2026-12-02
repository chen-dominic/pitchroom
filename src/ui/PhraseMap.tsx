import { useMemo } from "react";
import type { Step } from "../songs/song";

export function PhraseMap({
  steps,
  duration,
  time,
  voiceTrace,
}: {
  steps: Step[];
  duration: number;
  time: number | null;
  voiceTrace?: { time: number; midi: number }[];
}) {
  const pitches = useMemo(
    () =>
      steps.flatMap(
        (s) => s.contour?.map((p) => p.midi) ?? (s.pitch ? [s.pitch.midi] : []),
      ),
    [steps],
  );
  const voiced = voiceTrace?.map((p) => p.midi) ?? [];
  const low = Math.min(...pitches, ...voiced),
    high = Math.max(...pitches, ...voiced),
    span = Math.max(5, high - low);
  const center = (low + high) / 2;
  const bars = useMemo(() => {
    return steps.map((s, i) => {
      if (!s.pitch) return null;
      const x = (s.startTime / duration) * 1000,
        width = (s.duration / duration) * 1000;
      if (s.contour)
        return (
          <polyline
            key={i}
            points={s.contour
              .map((p) =>
                [x + width * p.at, 44 - ((p.midi - center) * 70) / span].join(
                  ",",
                ),
              )
              .join(" ")}
            fill="none"
            stroke="#c4a8ef"
            strokeWidth="4"
            vectorEffect="non-scaling-stroke"
          />
        );
      return (
        <rect
          key={i}
          x={x}
          y={44 - ((s.pitch.midi - center) * 70) / span}
          width={Math.max(0.6, width - Math.min(4, width * 0.1))}
          height={7}
          rx={2}
          fill="#a8d9c3"
        />
      );
    });
  }, [steps, duration, center, span]);
  const x =
    time === null
      ? null
      : Math.max(0, Math.min(1000, (time / duration) * 1000));
  return (
    <svg
      className="phrase-map"
      viewBox="0 0 1000 96"
      preserveAspectRatio="none"
      role="img"
      aria-label="Melody contour. Higher bars indicate higher pitches. Longer bars indicate longer notes."
    >
      {[12, 30, 48, 66, 84].map((y) => (
        <line
          key={y}
          x1="0"
          x2="1000"
          y1={y}
          y2={y}
          stroke="#40504a"
          strokeWidth="1"
        />
      ))}
      {bars}
      {voiceTrace
        ?.filter((p) => p.time <= duration)
        .map((p) => (
          <circle
            key={p.time}
            cx={(1000 * p.time) / duration}
            cy={Math.min(92, Math.max(4, 44 - ((p.midi - center) * 70) / span))}
            r="3"
            fill="#57b794"
          />
        ))}
      {x !== null && (
        <line
          x1={x}
          x2={x}
          y1={0}
          y2={96}
          stroke="#ddd0ff"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
