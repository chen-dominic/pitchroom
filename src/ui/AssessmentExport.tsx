import { useState } from "react";
import type { Settings } from "../core/store";
import {
  buildReport,
  coachPrompt,
  entries,
  jsonReport,
  markdown,
  periods,
  selectSessions,
} from "../assessment/report";
import type { Session } from "../assessment/session";
import { readRange } from "../training/voice";
import { labelSession } from "./VocalProfile";
function download(text: string, ext: string, mime: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: mime + ";charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "pitchroom-vocal-assessment-" +
    new Date().toISOString().slice(0, 10) +
    "." +
    ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function AssessmentExport({
  sessions,
  settings,
  initial,
}: {
  sessions: Session[];
  settings: Settings;
  initial: string;
}) {
  const [period, setPeriod] = useState<string>(
      initial === "all" ? periods[4] : initial ? periods[3] : periods[0],
    ),
    [ids, setIds] = useState<string[]>(
      initial && initial !== "all" ? [initial] : [],
    ),
    [detail, setDetail] = useState(false),
    [traces, setTraces] = useState(false),
    [context, setContext] = useState(""),
    [includeLegacy, include] = useState(false),
    [status, say] = useState("");
  const selected = selectSessions(sessions, period, ids),
    legacy = readRange(),
    report = buildReport(
      selected,
      sessions,
      context,
      includeLegacy ? legacy : null,
    ),
    text = markdown(report, detail);
  const available = !!(selected.length || report.legacy),
    rows = entries(selected);
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      say("Copied to clipboard.");
    } catch {
      say("Clipboard unavailable. Select the text below to copy it.");
    }
  }
  function csv() {
    if (!rows.length) return;
    const cols = Object.keys(rows[0].a.result.metrics);
    download(
      [
        [
          "sessionId",
          "takeId",
          "dateISO",
          "targetMidi",
          "targetHz",
          "direction",
          "quality",
          "effort",
          ...cols,
        ],
        ...rows.map(({ s, a }) => [
          s.id,
          a.id,
          new Date(a.date).toISOString(),
          a.result.target.midi,
          a.result.target.hz,
          a.direction,
          a.result.quality,
          a.annotation.effort,
          ...Object.values(a.result.metrics),
        ]),
      ]
        .map((row) => row.map((v) => v ?? "").join(","))
        .join("\r\n"),
      "csv",
      "text/csv",
    );
  }
  return (
    <section className="panel stats lab-panel">
      <h2>Coaching export</h2>
      <p>
        Choose the evidence to share with your coach. Earlier comparable takes
        are summarized with their dates.
      </p>
      <div className="lab-fields">
        <label>
          Include assessments
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {periods.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Markdown format
          <select
            aria-label="Markdown format"
            value={detail ? "Detailed" : "Concise"}
            onChange={(e) => setDetail(e.target.value === "Detailed")}
          >
            <option>Concise</option>
            <option>Detailed</option>
          </select>
        </label>
      </div>
      {period === periods[3] && (
        <div className="lab-choices">
          {sessions.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={ids.includes(s.id)}
                onChange={(e) =>
                  setIds(
                    e.target.checked
                      ? [...ids, s.id]
                      : ids.filter((x) => x !== s.id),
                  )
                }
              />
              {labelSession(s)}
            </label>
          ))}
        </div>
      )}
      {legacy && (
        <label className="lab-check">
          <input
            type="checkbox"
            checked={includeLegacy}
            onChange={(e) => include(e.target.checked)}
          />
          Also include the earlier range check from{" "}
          {new Date(legacy.date).toLocaleDateString()}
        </label>
      )}
      <label>
        Context for your coach <small>Optional</small>
        <textarea
          maxLength={4000}
          value={context}
          placeholder="What felt different today? What would you like to work on?"
          onChange={(e) => setContext(e.target.value)}
        />
      </label>
      <label className="lab-check">
        <input
          type="checkbox"
          checked={traces}
          onChange={(e) => setTraces(e.target.checked)}
        />
        Include saved pitch traces in JSON
      </label>
      <p>
        {selected.length} assessments · {rows.length} takes
      </p>
      <div className="report-actions">
        <button
          className="primary"
          disabled={!available}
          onClick={() => void copy(text)}
        >
          Copy report
        </button>
        <button
          className="soft"
          disabled={!available}
          onClick={() => download(text, "md", "text/markdown")}
        >
          Download Markdown
        </button>
        <button
          className="soft"
          disabled={!available}
          onClick={async () => {
            try {
              download(
                JSON.stringify(
                  await jsonReport(report, settings, traces),
                  null,
                  2,
                ),
                "json",
                "application/json",
              );
              say("JSON export ready.");
            } catch {
              say("Export failed. Try again without traces.");
            }
          }}
        >
          Download JSON
        </button>
        <button className="soft" disabled={!rows.length} onClick={csv}>
          Download CSV
        </button>
      </div>
      {available && (
        <details>
          <summary>Preview report</summary>
          <textarea
            aria-label="Assessment report preview"
            className="report-preview"
            readOnly
            value={text}
          />
        </details>
      )}
      <h3>Prompt for your coach</h3>
      <p>{coachPrompt}</p>
      <button className="soft" onClick={() => void copy(coachPrompt)}>
        Copy coaching prompt
      </button>
      <p role="status">{status}</p>
    </section>
  );
}
