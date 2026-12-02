import { useState } from "react";
import type { Settings } from "../core/store";
import { note } from "../core/music";
import {
  activities,
  readActivity,
  skillGroups,
  coachQuestion,
} from "../musicianship/activity";
import { readAssessments } from "../assessment/session";
import {
  musicReport,
  musicMarkdown,
  selectActivity,
} from "../musicianship/report";
import { readAttempts } from "../training/session";
import { readSongResults } from "../songs/storage";
import { Choice } from "./MusicTools";
export function MusicProgress({ s }: { s: Settings }) {
  const [period, time] = useState("All dates"),
    [kind, filter] = useState("All exercises"),
    [session, select] = useState("All sessions"),
    [message, msg] = useState("");
  const all = readActivity(),
    ids = [...new Set(all.flatMap((a) => (a.sessionId ? [a.sessionId] : [])))];
  const since =
    period === "All dates"
      ? 0
      : Date.now() - (period === "Last week" ? 7 : 30) * 86400000;
  const filters = { since, period, kind, session },
    rows = selectActivity(all, filters),
    groups = skillGroups(rows);
  function report(format: "json" | "md") {
    const payload = musicReport(
      all,
      filters,
      s,
      readAssessments(),
      readAttempts(),
      readSongResults(),
    );
    const markdown = format === "md",
      data = markdown
        ? musicMarkdown(payload)
        : JSON.stringify(payload, null, 2);
    const url = URL.createObjectURL(
        new Blob([data], {
          type: markdown ? "text/markdown;charset=utf-8" : "application/json",
        }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = "pitchroom-musicianship." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel music-panel">
      <h2>Musicianship progress</h2>
      <div className="music-fields">
        <Choice
          label="Period"
          value={period}
          options={["All dates", "Last week", "Last 30 days"]}
          onChange={time}
        />
        <Choice
          label="Activity"
          value={kind}
          options={["All exercises", ...activities]}
          onChange={filter}
        />
        {ids.length > 0 && (
          <Choice
            label="Training session"
            value={session}
            options={["All sessions", ...ids]}
            onChange={select}
          />
        )}
      </div>
      {rows.length ? (
        <>
          <p>
            {rows.length} observations · configured range {note(s.low).name}–
            {note(s.high).name}
          </p>
          {groups.slice(0, 6).map((g) => (
            <p key={g.skill}>
              <b>{g.skill}</b>
              <br />
              {g.hits}/{g.count} matched · latest {g.recent.length} attempts{" "}
              {g.recent.map((ok) => (ok ? "✓" : "×")).join(" ")}
            </p>
          ))}
          <details>
            <summary>Recent observations</summary>
            {rows.slice(0, 20).map((a) => (
              <p key={a.id}>
                {new Date(a.date).toLocaleDateString()} · {a.topic} · {a.detail}
              </p>
            ))}
          </details>
        </>
      ) : (
        <p>
          No musicianship observations for this selection. Try a lesson check or
          a musical ear round.
        </p>
      )}
      <div className="report-actions">
        <button className="soft" onClick={() => report("json")}>
          Export musicianship JSON
        </button>
        <button className="soft" onClick={() => report("md")}>
          Export summary Markdown
        </button>
        <button
          className="soft"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(coachQuestion);
              msg("Coaching prompt copied.");
            } catch {
              msg(coachQuestion);
            }
          }}
        >
          Copy coaching prompt
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
