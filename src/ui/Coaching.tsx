import { useState } from "react";
import { Download } from "lucide-react";
import { readActivity } from "../musicianship/activity";
import { type HoldTake, signed } from "../core/holds";
import { note, type PracticeSession } from "../core/music";
import { coachingReport } from "../core/report";
import type { Settings } from "../core/store";

import type { SongResult } from "../songs/scoring";
import type { WarmupSession } from "../core/warmups";
import type { Attempt, TrainingSession } from "../training/session";
export function Coaching({
  sessions,
  attempts,
  warmups,
  songResults,
  rows,
  takes,
  settings,
}: {
  sessions: TrainingSession[];
  attempts: Attempt[];
  songResults: SongResult[];
  warmups: WarmupSession[];
  rows: PracticeSession[];
  takes: HoldTake[];
  settings: Settings;
}) {
  const [report, setReport] = useState(""),
    [message, setMessage] = useState("");
  const musicianship = readActivity();
  function download() {
    const url = URL.createObjectURL(
      new Blob([report], { type: "text/markdown;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "pitchroom-practice-" + new Date().toISOString().slice(0, 10) + ".md";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <section className="panel stats">
        <h2>Sustained notes</h2>
        <p>
          {takes.length
            ? "Latest takes · compare repeated holds on the same target."
            : "Measure a three-second hold in Live pitch to see your results here."}
        </p>
        {takes.length > 0 && (
          <div className="table-scroll">
            <table className="takes">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Target</th>
                  <th>Start</th>
                  <th>End drift</th>
                  <th>Spread</th>
                  <th>In tune</th>
                </tr>
              </thead>
              <tbody>
                {takes.slice(0, 10).map((t) => (
                  <tr key={t.id}>
                    <td>{new Date(t.date).toLocaleString()}</td>
                    <td>{note(t.target).name}</td>
                    <td>{signed(t.onset)}</td>
                    <td>{signed(t.drift)}</td>
                    <td>{Math.round(t.spread)} ¢</td>
                    <td>{Math.round(t.inTune)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel stats">
        <h2>Coaching report</h2>
        <p>
          Take your pitch history to your own ChatGPT. The report includes
          exercise results, warm-ups, song sing-throughs, sustained notes,
          dates, and practice settings. Audio stays on your device.
        </p>
        <div className="report-actions">
          <button
            className="soft"
            disabled={
              !rows.length &&
              !takes.length &&
              !songResults.length &&
              !warmups.length &&
              !sessions.length &&
              !attempts.length &&
              !musicianship.length
            }
            onClick={() => {
              setReport(
                coachingReport(
                  rows,
                  takes,
                  settings,
                  new Date(),
                  songResults,
                  warmups,
                  sessions,
                  attempts,
                  musicianship,
                ),
              );
              setMessage("");
            }}
          >
            Preview report
          </button>
        </div>
        {report && (
          <>
            <textarea
              aria-label="Coaching report preview"
              className="report-preview"
              readOnly
              value={report}
            />
            <div className="report-actions">
              <button className="primary" onClick={download}>
                <Download />
                Download report
              </button>
              <button
                className="soft"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(report);
                    setMessage("Copied. Paste the report into your chat.");
                  } catch {
                    setMessage(
                      "Select the report text to copy it, or download the file.",
                    );
                  }
                }}
              >
                Copy report
              </button>
            </div>
            <p role="status">
              {message ||
                "Attach the downloaded file to a chat, or paste the text. A coaching question is included."}
            </p>
          </>
        )}
      </section>
    </>
  );
}
