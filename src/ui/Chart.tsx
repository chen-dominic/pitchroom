import { useEffect, useRef } from "react";
import type { StudioAudio } from "../audio/input";
import { note, pitch } from "../core/music";
export function Chart({
  audio,
  target,
  tuning,
  locked,
  example,
  flats,
}: {
  audio: StudioAudio;
  target: number;
  tuning: number;
  locked: boolean;
  example: boolean;
  flats: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    center = useRef(target);
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!;
    let frame = 0,
      last = 0;
    if (example || audio.state !== "active") center.current = target;
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      if (now - last < 48) return;
      last = now;
      const w = c.clientWidth,
        h = c.clientHeight,
        dpr = Math.min(window.devicePixelRatio, 2);
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const obs = audio.history,
        hz = obs.at(-1)?.hz,
        latest = hz ? pitch(hz, tuning) : null;
      if (!locked && latest !== null && Math.abs(latest - center.current) > 4)
        center.current = Math.round(latest);
      const x0 = 34,
        end = w - 12,
        top = 12,
        bottom = h - 27;
      const low = center.current - 6,
        y = (n: number) => bottom - ((n - low) / 12) * (bottom - top);
      ctx.font = "11px ui-monospace, monospace";
      ctx.textBaseline = "middle";
      for (let n = low; n <= low + 12; n++) {
        const name = note(n, tuning, flats).name;
        const major = n % 12 === 0 || n === target;
        ctx.strokeStyle = major ? "#52605e" : "#374240";
        ctx.lineWidth = major ? 1 : 0.5;
        ctx.beginPath();
        ctx.moveTo(x0, y(n));
        ctx.lineTo(end, y(n));
        ctx.stroke();
        if ((!/[♯♭]/.test(name) && (h > 220 || n % 2 === 0)) || major) {
          ctx.fillStyle = n === target ? "#c1b1ff" : "#a1adaa";
          ctx.fillText(name, 0, y(n));
        }
      }
      for (let i = 0; i <= 4; i++) {
        const x = x0 + ((end - x0) * i) / 4;
        ctx.strokeStyle = "#394340";
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
        ctx.fillStyle = "#a1adaa";
        ctx.textAlign = i === 4 ? "right" : "left";
        ctx.fillText(i === 4 ? "Now" : i * 3 - 12 + "s", x, bottom + 18);
        ctx.textAlign = "left";
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, top, end - x0, bottom - top);
      ctx.clip();
      ctx.strokeStyle = "#b3a1e8";
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(x0, y(target));
      ctx.lineTo(end, y(target));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = "#9ee9c9";
      ctx.lineJoin = "round";
      let joined = false,
        prev = 0;
      const point = (x: number, n: number) => {
        if (joined) ctx.lineTo(x, y(n));
        else ctx.moveTo(x, y(n));
        joined = true;
      };
      if (example) {
        for (let i = 0; i <= 420; i++) {
          const t = i / 420;
          if ((t > 0.29 && t < 0.32) || (t > 0.66 && t < 0.69)) {
            joined = false;
            continue;
          }
          const glide = (a: number, b: number) =>
            1 / (1 + Math.exp(-(t - a) * b));
          point(
            x0 + t * (end - x0),
            target -
              3.7 +
              2 * glide(0.1, 130) +
              1.7 * glide(0.22, 115) +
              1.9 * glide(0.43, 125) -
              1.6 * glide(0.57, 100) -
              1.8 * glide(0.7, 150) +
              1.6 * glide(0.82, 90) +
              0.15 * Math.sin(i * 0.4) +
              0.08 * Math.sin(i * 1.31),
          );
        }
      } else
        for (const o of obs) {
          if (o.time < now - 12000 || !o.hz) {
            joined = false;
            continue;
          }
          if (o.time - prev > 130) joined = false;
          prev = o.time;
          point(
            end - ((now - o.time) / 12000) * (end - x0),
            pitch(o.hz, tuning),
          );
        }
      ctx.stroke();
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [audio, target, tuning, locked, example, flats]);
  return (
    <canvas
      ref={ref}
      aria-label={
        example
          ? "Example pitch trace over twelve seconds"
          : "Live pitch history over twelve seconds"
      }
      role="img"
    />
  );
}
