import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { songPrompt, validateSong, type Song } from "../songs/song";
export function SongImport({ added }: { added: (s: Song) => void }) {
  const [info, setInfo] = useState(""),
    [json, setJson] = useState(""),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const prompt = songPrompt.replace(
    "[SONG TITLE, SECTION, AND VOCAL PART]",
    () => info.trim() || "[SONG TITLE, SECTION, AND VOCAL PART]",
  );
  function add() {
    try {
      if (json.length > 100000)
        throw Error("Paste one snippet at a time (100 KB maximum).");
      const text = json
        .trim()
        .replace(/^\x60\x60\x60(?:json)?\s*\n?/i, "")
        .replace(/\s*\x60\x60\x60$/, "");
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw Error(
          "The JSON could not be read. Paste the complete object, including both outer braces.",
        );
      }
      const song = validateSong(raw);
      added(song);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this snippet.");
    }
  }
  return (
    <section className="song-import">
      <p>
        Enter the song details, copy the prompt into your AI tool, then paste
        its JSON here. Check the melody by ear after importing.
      </p>
      <label>
        Song, section and vocal part
        <input
          value={info}
          onChange={(e) => {
            setInfo(e.target.value);
            setMessage("");
          }}
          placeholder="e.g. Rewrite the Stars, bridge, male part"
        />
      </label>
      <details>
        <summary>View AI prompt</summary>
        <textarea
          className="report-preview"
          readOnly
          aria-label="AI prompt"
          value={prompt}
        />
      </details>
      <button
        className="soft"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(prompt);
            setMessage("Prompt copied.");
          } catch {
            setMessage("Open View AI prompt to select and copy the text.");
          }
        }}
      >
        <Copy />
        Copy AI prompt
      </button>
      <span role="status">{message}</span>
      <label>
        Snippet JSON
        <textarea
          className="report-preview"
          placeholder='{"version":1, "title":"…", "section":"…", "events":[…]}'
          value={json}
          onChange={(e) => {
            setJson(e.target.value);
            setError("");
          }}
        />
      </label>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={!json.trim()} onClick={add}>
        <Plus />
        Add to my library
      </button>
    </section>
  );
}
