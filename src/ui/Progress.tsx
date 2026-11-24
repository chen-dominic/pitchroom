import { Activity } from "lucide-react";
import { note, type PracticeSession } from "../core/music";
export function Progress({
  rows,
  start,
}: {
  rows: PracticeSession[];
  start: () => void;
}) {
  if (!rows.length)
    return (
      <section className="panel exercise-stage">
        <div className="exercise-icon">
          <Activity />
        </div>
        <h2>Your first session starts here</h2>
        <p>Complete a pitch match to see your accuracy and practice history.</p>
        <button className="primary" onClick={start}>
          Start practice
        </button>
      </section>
    );
  const pct = (n: number, d: number) =>
    d ? Math.round((n / d) * 100) + "%" : "—";
  const blind = rows.filter((r) => r.mode === "Ear training"),
    corrected = blind.filter((r) => r.corrected),
    misses = new Map<number, number>(),
    groups = new Map<string, PracticeSession[]>();
  for (const r of rows) {
    if (!r.first.correct) misses.set(r.target, (misses.get(r.target) || 0) + 1);
    const key = r.group || r.id;
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  const metrics = [
    ["Exercises", rows.length],
    [
      "First-attempt error",
      Math.round(
        rows.reduce((n, r) => n + Math.abs(r.first.cents), 0) / rows.length,
      ) + " ¢",
    ],
    [
      "Blind first attempts",
      pct(blind.filter((r) => r.first.correct).length, blind.length),
    ],
    [
      "Guided blind retries",
      pct(
        corrected.filter((r) => r.corrected?.correct).length,
        corrected.length,
      ),
    ],
  ];
  return (
    <>
      <div className="metrics">
        {metrics.map(([k, v]) => (
          <div className="panel" key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <div className="panel stats">
        <h2>Session history</h2>
        <p>Accuracy is the share of first attempts inside your tolerance.</p>
        {[...groups.values()]
          .sort((a, b) => b[0].date - a[0].date)
          .map((g) => {
            const count = g.filter((r) => r.first.correct).length;
            return (
              <div className="session" key={g[0].id}>
                <div>
                  <strong>{g[0].mode}</strong>
                  <small>
                    {new Date(g[0].date).toLocaleString()} · {g.length}{" "}
                    {g.length === 1 ? "round" : "rounds"}
                  </small>
                </div>
                <div className="accuracy">
                  <progress value={count / g.length} max={1} />
                  <b>{pct(count, g.length)}</b>
                </div>
              </div>
            );
          })}
      </div>
      <section className="panel stats">
        <h2>Frequently missed notes</h2>
        {misses.size ? (
          [...misses]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([m, n]) => (
              <p key={m}>
                <b>{note(m).name}</b> · {n} first-attempt{" "}
                {n === 1 ? "miss" : "misses"}
              </p>
            ))
        ) : (
          <p>Every recorded first attempt was within tolerance.</p>
        )}
      </section>
    </>
  );
}
