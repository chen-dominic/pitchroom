import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Code2, SlidersHorizontal } from "lucide-react";
import { validateSong, type Song } from "../songs/song";

export function SongDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const focus = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      focus?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="song-dialog"
      aria-labelledby="song-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <header>
        <h2 id="song-dialog-title">{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={close}
        >
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function SongEditor({
  song,
  save,
}: {
  song: Song;
  save: (s: Song) => void;
}) {
  const [draft, setDraft] = useState(song),
    [json, setJson] = useState(""),
    [advanced, mode] = useState(false),
    [error, setError] = useState("");
  function parse() {
    if (json.length > 100000) throw Error("Keep the snippet under 100 KB.");
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      throw Error("Check the JSON syntax before saving.");
    }
    return validateSong(data);
  }
  function editMode() {
    try {
      if (advanced) setDraft(parse());
      else setJson(JSON.stringify(draft, null, 2));
      mode(!advanced);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <form
      className="song-import"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          save(advanced ? parse() : validateSong(draft));
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      {advanced ? (
        <label>
          Song JSON
          <textarea
            className="report-preview code-input"
            value={json}
            onChange={(e) => setJson(e.target.value)}
            spellCheck={false}
          />
        </label>
      ) : (
        <>
          <label>
            Song title
            <input
              value={draft.title}
              maxLength={100}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </label>
          <label>
            Section
            <input
              value={draft.section}
              maxLength={100}
              onChange={(e) => setDraft({ ...draft, section: e.target.value })}
            />
          </label>
          <label>
            Cover image URL{" "}
            <input
              type="url"
              placeholder="https://…"
              value={draft.imageUrl ?? ""}
              onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <div className="editor-footer">
        <button className="text-button" type="button" onClick={editMode}>
          {advanced ? <SlidersHorizontal size={16} /> : <Code2 size={16} />}{" "}
          {advanced ? "Song details" : "Advanced JSON"}
        </button>
        <button className="primary">Save changes</button>
      </div>
    </form>
  );
}
