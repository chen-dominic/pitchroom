import { useEffect, useRef, useState } from "react";
import type { StudioAudio } from "../audio/input";
import {
  clipEvents,
  listClips,
  loadClip,
  temporaryClip,
  type Clip,
  type ReviewMode,
  type TakeInfo,
} from "../audio/recordings";

export function TakePlayback({
  id,
  audio,
  volume,
  onListen,
}: {
  id?: string | null;
  audio: StudioAudio;
  volume: number;
  onListen?: () => void;
}) {
  const [clip, setClip] = useState<Clip | null>(null),
    [error, fail] = useState(""),
    [mode, select] = useState<ReviewMode | null>(null),
    [aligned, setAligned] = useState(true);
  const stop = useRef<(() => void) | undefined>(),
    generation = useRef(0);
  useEffect(() => {
    let live = true;
    setClip(null);
    fail("");
    select(null);
    if (id)
      void loadClip(id)
        .then((c) => {
          if (live) setClip(c);
        })
        .catch(() => {
          if (live) fail("Audio unavailable for this take.");
        });
    return () => {
      live = false;
      generation.current = generation.current + 1;
      stop.current?.();
      stop.current = undefined;
    };
  }, [id]);
  function listen(next: ReviewMode) {
    const current = ++generation.current;
    stop.current?.();
    stop.current = undefined;
    if (!clip || mode === next) {
      select(null);
      return;
    }
    onListen?.();
    select(next);
    fail("");
    const playback = audio.review(
      clip,
      next,
      volume,
      () => {
        if (current === generation.current) select(null);
      },
      aligned,
    );
    stop.current = playback.stop;
    playback.ready.catch(() => {
      if (current === generation.current) {
        select(null);
        fail("Playback failed. Try again or check your audio output.");
      }
    });
  }
  if (id === null)
    return (
      <small role="status">Audio capture was unavailable for this take.</small>
    );
  if (!id) return null;
  return (
    <section className="take-playback" aria-label="Compare your recording">
      <strong>Listen back</strong>
      <div className="review-buttons">
        {(
          [
            ["voice", "My take"],
            ["reference", "Reference"],
            ["together", "Together"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="soft"
            disabled={!clip}
            aria-pressed={mode === key}
            onClick={() => listen(key)}
          >
            {mode === key ? "Stop · " : ""}
            {label}
          </button>
        ))}
      </div>
      {!!clip?.info.responseDelayMs && (
        <label className="lab-check">
          <input
            type="checkbox"
            checked={aligned}
            onChange={(e) => {
              generation.current++;
              stop.current?.();
              select(null);
              setAligned(e.target.checked);
            }}
          />{" "}
          Align reference with my response ({clip.info.responseDelayMs} ms)
        </label>
      )}
      {(error || !clip || temporaryClip(id)) && (
        <small role="status">
          {error ||
            (!clip
              ? "Preparing recording…"
              : "Browser storage is unavailable. This recording is available for this visit.")}
        </small>
      )}
    </section>
  );
}
export function RecordingHistory({
  audio,
  volume,
}: {
  audio: StudioAudio;
  volume: number;
}) {
  const [takes, setTakes] = useState<TakeInfo[]>([]),
    [selected, select] = useState(""),
    [all, showAll] = useState(false);
  useEffect(() => {
    let live = true,
      seq = 0;
    const refresh = () => {
      const id = ++seq;
      void listClips().then((list) => {
        if (live && id === seq) setTakes(list);
      });
    };
    clipEvents.addEventListener("change", refresh);
    refresh();
    return () => {
      live = false;
      clipEvents.removeEventListener("change", refresh);
    };
  }, []);
  if (!takes.length) return null;
  return (
    <section className="panel stats">
      <h2>Recordings</h2>
      <p>Hear your voice and the reference from each take.</p>
      {(all ? takes : takes.slice(0, 8)).map((t) => (
        <div key={t.id}>
          <div className="session">
            <div>
              <strong>{t.title}</strong>
              <small>
                {t.exercise} · {new Date(t.date).toLocaleString()} ·{" "}
                {t.duration.toFixed(1)} s
              </small>
            </div>
            <button
              className="soft"
              aria-expanded={selected === t.id}
              onClick={() => select(selected === t.id ? "" : t.id)}
            >
              {selected === t.id ? "Close" : "Listen"}
            </button>
          </div>
          {selected === t.id && (
            <TakePlayback id={t.id} audio={audio} volume={volume} />
          )}
        </div>
      ))}
      {takes.length > 8 && (
        <button className="soft" onClick={() => showAll(!all)}>
          {all ? "Show recent" : "Show all recordings"}
        </button>
      )}
    </section>
  );
}
