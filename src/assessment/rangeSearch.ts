import type { Session } from "./session";

// Only credit the interval between two successive reliable on-target readings.
export class RangeTimer {
  earnedMs = 0;
  private last: number | null = null;
  observe(time: number, correct: boolean) {
    if (
      correct &&
      this.last !== null &&
      time > this.last &&
      time - this.last <= 125
    )
      this.earnedMs = Math.min(2000, this.earnedMs + time - this.last);
    this.last = correct ? time : null;
  }
}

export function quickTarget(session: Session, turn: boolean) {
  const center = session.plan[0].midi;
  const direction = session.plan[session.cursor].direction;
  function probe(sign: 1 | -1) {
    const side = sign === 1 ? ("Ascending" as const) : ("Descending" as const);
    const edge = sign === 1 ? 84 - center : center - 36;
    let inside = 0,
      outside = Infinity;
    for (let i = 1; i <= session.cursor; i++) {
      const p = session.plan[i];
      if (p.direction !== side) continue;
      const distance = Math.abs(p.midi - center);
      const a = session.attempts.filter((a) => a.index === i).at(-1);
      if (!a) continue;
      if (a.annotation.effort === 2 && a.earnedMs === 2000)
        inside = Math.max(inside, distance);
      else outside = Math.min(outside, distance);
    }
    const next = Number.isFinite(outside)
      ? Math.floor((inside + outside) / 2)
      : Math.min(inside + 4, edge);
    return next > inside
      ? { midi: center + next * sign, direction: side }
      : null;
  }
  if (direction === "Ascending") return turn ? null : probe(1);
  return (!turn && probe(-1)) || probe(1);
}
