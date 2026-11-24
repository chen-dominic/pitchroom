import type { SongResult } from "../songs/scoring";
import { shiftLabel } from "../songs/song";
export function SongHistory({ results }: { results: SongResult[] }) {
  if (!results.length) return null;
  return (
    <section className="panel stats">
      <h2>Song sing-throughs</h2>
      <p>
        Scores show the share of scheduled singing time spent within your pitch
        tolerance.
      </p>
      <div className="table-scroll">
        <table className="takes">
          <thead>
            <tr>
              {[
                "When",
                "Song / section",
                "Shift",
                "Score",
                "Voice detected",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.date).toLocaleString()}</td>
                <td>
                  {r.title} · {r.section}
                </td>
                <td>{shiftLabel(r.shift)}</td>
                <td>{r.score}%</td>
                <td>{r.coverage}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
