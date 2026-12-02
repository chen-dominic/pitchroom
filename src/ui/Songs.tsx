import { useEffect, useState } from "react";
import { Pencil, Plus, Play } from "lucide-react";
import type { StudioAudio } from "../audio/input";
import type { Settings } from "../core/store";
import type { SongResult } from "../songs/scoring";
import {
  readLibrary,
  saveLibraryEntry,
  type LibraryEntry,
} from "../songs/storage";
import { type Song } from "../songs/song";
import { SongPlayer } from "./SongPlayer";
import { SongImport } from "./SongImport";
import { SongDialog, SongEditor } from "./SongDialog";
import { SongCover } from "./SongCover";

export function Songs({
  audio,
  s,
  onResult,
  fitOnOpen = false,
  workshop,
}: {
  audio: StudioAudio;
  s: Settings;
  fitOnOpen?: boolean;
  workshop?: (id: string) => void;
  onResult: (r: SongResult) => void;
}) {
  const [entries, setEntries] = useState(readLibrary),
    [selected, select] = useState<LibraryEntry | null>(null);
  const [dialog, setDialog] = useState<"add" | LibraryEntry | null>(null);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("pitchroom.song.v1."))
        setEntries(readLibrary());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  function save(song: Song) {
    try {
      saveLibraryEntry(song, dialog && dialog !== "add" ? dialog : undefined);
    } catch (e) {
      if (e instanceof DOMException)
        throw Error(
          "Your browser could not save this change. Check that local storage is available.",
        );
      throw e;
    }
    setEntries(readLibrary());
    setDialog(null);
  }
  function back() {
    const id = selected?.id;
    select(null);
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(
          '[data-song-id="' + CSS.escape(id ?? "") + '"]',
        )
        ?.focus();
    });
  }
  if (selected)
    return (
      <>
        {workshop && (
          <button className="text-button" onClick={() => workshop(selected.id)}>
            Compare arrangements in Song Workshop
          </button>
        )}
        <SongPlayer
          song={selected.song}
          audio={audio}
          s={s}
          onResult={onResult}
          fitOnOpen={fitOnOpen}
          back={back}
        />
      </>
    );
  return (
    <section aria-label="Song library">
      <div className="page-heading library-heading">
        <div>
          <h1>Song library</h1>
          <p>Choose a phrase to sing.</p>
        </div>
        <button className="primary" onClick={() => setDialog("add")}>
          <Plus size={17} />
          Add a song
        </button>
      </div>
      <div className="album-grid">
        {entries.map((entry) => (
          <article key={entry.id} className="album-card">
            <button
              className="album-open"
              data-song-id={entry.id}
              onClick={() => {
                select(entry);
                window.scrollTo(0, 0);
              }}
              aria-label={
                "Practice " + entry.song.title + ", " + entry.song.section
              }
            >
              <span className="art-wrap">
                <SongCover entry={entry} />
                <span className="album-play">
                  <Play size={17} fill="currentColor" />
                </span>
              </span>
              <span className="album-title">{entry.song.title}</span>
              <span className="album-section">{entry.song.section}</span>
            </button>
            <button
              className="album-edit icon-button"
              aria-label={
                "Edit " + entry.song.title + ", " + entry.song.section
              }
              title="Edit song"
              onClick={() => setDialog(entry)}
            >
              <Pencil size={15} />
            </button>
          </article>
        ))}
      </div>
      {dialog && (
        <SongDialog
          title={dialog === "add" ? "Add a song" : "Edit song"}
          close={() => setDialog(null)}
        >
          {dialog === "add" ? (
            <SongImport added={save} />
          ) : (
            <SongEditor song={dialog.song} save={save} />
          )}
        </SongDialog>
      )}
    </section>
  );
}
