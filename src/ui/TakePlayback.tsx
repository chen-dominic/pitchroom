import { useEffect, useRef, useState } from "react";
import { readActivity, recordActivity } from "../musicianship/activity";
import type { StudioAudio } from "../audio/input";
import {
  clipEvents,
  listClips,
  loadClip,
  localWav,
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
export function PerformanceReview({
  id,
  audio,
  title,
  sessionId,
  volume,
}: {
  id: string;
  audio: StudioAudio;
  title: string;
  sessionId?: string;
  volume: number;
}) {
  const [url, setUrl] = useState(""),
    [hasReference, setReference] = useState(false),
    [loop, repeat] = useState(false),
    [annotation, edit] = useState(""),
    [message, msg] = useState(""),
    [notes, setNotes] = useState(() =>
      readActivity().filter((a) => a.clip === id && a.position !== undefined),
    ),
    media = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    let alive = true,
      u = "";
    setUrl("");
    void loadClip(id)
      .then((c) => {
        if (alive) {
          u = URL.createObjectURL(localWav(c));
          setUrl(u);
          setReference(c.info.reference.some((s) => s.pitch));
        }
      })
      .catch(() => {
        if (alive) msg("Recording unavailable for this take.");
      });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  useEffect(() => {
    if (media.current) media.current.volume = Math.max(0, Math.min(volume, 1));
  }, [volume, url]);
  function annotate() {
    const position = media.current?.currentTime ?? 0;
    const saved = recordActivity({
      kind: "Sing and play",
      topic: title,
      sessionId: sessionId ?? null,
      assistance: "Exploration",
      correct: null,
      clip: id,
      position,
      detail: position.toFixed(1) + "s · " + annotation.trim(),
    });
    setNotes(
      readActivity().filter((a) => a.clip === id && a.position !== undefined),
    );
    edit("");
    msg(
      saved
        ? "Timestamped observation saved to Progress."
        : "Observation saved for this visit only.",
    );
  }
  return (
    <section className="music-panel">
      <h3>Review your recording</h3>
      {url && (
        <>
          <audio
            ref={media}
            aria-label="Performance recording"
            controls
            src={url}
            loop={loop}
            onPlay={() => audio.stopReference()}
          />
          <label>
            <input
              type="checkbox"
              checked={loop}
              onChange={(e) => repeat(e.target.checked)}
            />{" "}
            Loop this take
          </label>
          <label>
            Observation at playback position
            <input
              value={annotation}
              maxLength={500}
              onChange={(e) => edit(e.target.value)}
              placeholder="How did the phrase feel?"
            />
          </label>
          <button
            className="soft"
            disabled={!annotation.trim()}
            onClick={annotate}
          >
            Save observation
          </button>
          {notes.map((a) => (
            <button
              key={a.id}
              className="text-button"
              onClick={() => {
                if (media.current) media.current.currentTime = a.position!;
              }}
            >
              {a.detail}
            </button>
          ))}
          {hasReference && (
            <TakePlayback
              id={id}
              audio={audio}
              volume={volume}
              onListen={() => media.current?.pause()}
            />
          )}
        </>
      )}
      <small role="status">
        {message || (!url ? "Preparing recording…" : "")}
      </small>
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
          {selected === t.id &&
            (t.exercise === "Sing and play" ? (
              <PerformanceReview
                id={t.id}
                title={t.title}
                audio={audio}
                volume={volume}
              />
            ) : (
              <TakePlayback id={t.id} audio={audio} volume={volume} />
            ))}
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
