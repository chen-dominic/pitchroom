import { useState, useEffect, useRef } from "react";
import type { Change } from "../ukulele/sheet";
import {
  symbol,
  transpose,
  voicing,
  tones,
  pc,
  chordNames,
} from "../theory/music";
import { shapes, sounding, type Tuning } from "../ukulele/instrument";
import { Choice, useTransport, useInput, type StudioProps } from "./MusicTools";
import { type RecordingWindow } from "../audio/recordings";
import { readLibrary } from "../songs/storage";
import { timeline } from "../songs/song";
import { note } from "../core/music";
import { recordActivity } from "../musicianship/activity";
import { PerformanceReview } from "./TakePlayback";
const modes = [
  "Listen, then sing",
  "Headphone accompaniment",
  "Acoustic recording",
] as const;
export function SingAndPlay({
  audio,
  s,
  changes,
  bpm,
  capo,
  shift,
  tuning,
  back,
  sessionId,
}: StudioProps & {
  sessionId?: string;
  changes: Change[];
  bpm: number;
  capo: number;
  shift: number;
  tuning: Tuning;
  back: () => void;
}) {
  const [mode, select] = useState<(typeof modes)[number]>(modes[0]),
    [phase, setPhase] = useState<"idle" | "preparing" | "running">("idle"),
    [start, setStart] = useState(0),
    [elapsed, tick] = useState(0),
    [clip, saveClip] = useState<string | null>(null),
    [message, msg] = useState(""),
    [library] = useState(readLibrary),
    [songId, chooseSong] = useState(""),
    [octave, oct] = useState(0);
  const input = useInput({ audio, s }),
    player = useTransport({ audio, s }),
    capture = useRef<RecordingWindow | null>(null),
    generation = useRef(0),
    owned = useRef(false);
  const song = library.find((l) => l.id === songId)?.song;
  const melody = song
    ? timeline(song, shift + capo + 12 * octave, s.tuning, s.flats)
    : [];
  const first =
    melody.find((x) => x.pitch)?.pitch?.midi ??
    s.low + pc(changes[0].chord.root + shift + capo - s.low);
  const alternating = mode === modes[0],
    mixed = mode === modes[2];
  const chords = changes.map((change) => ({
    ...change,
    form: transpose(change.chord, shift),
    sound: transpose(change.chord, shift + capo),
    seconds: (change.beats * 60) / bpm,
    response: alternating ? Math.max(2, (change.beats * 60) / bpm) : 0,
  }));
  const total = chords.reduce((n, c) => n + c.seconds + c.response, 0);
  let rem = elapsed;
  let index = chords.findIndex((c) => {
    const t = c.seconds + c.response;
    if (rem < t) return true;
    rem -= t;
    return false;
  });
  if (index < 0) index = chords.length - 1;
  const active = chords[index],
    singing = !alternating || rem >= active.seconds + 0.33;
  const recordedMode = useRef(mode);
  const cleanup = () => {
    generation.current++;
    capture.current?.cancel();
    capture.current = null;
    audio.stopReference();
    if (owned.current) {
      audio.stop();
      owned.current = false;
    }
  };
  const cleanupRef = useRef(cleanup);
  cleanupRef.current = cleanup;
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        cleanupRef.current();
        setPhase("idle");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cleanupRef.current();
    };
  }, []);
  async function begin() {
    cleanup();
    setPhase("preparing");
    msg("");
    saveClip(null);
    const id = generation.current;
    if (audio.state !== "active") {
      owned.current = true;
      if (!(await audio.start(s.device))) {
        if (id === generation.current) setPhase("idle");
        return;
      }
    }
    if (id !== generation.current) return;
    const events = chords.flatMap((c) => {
      const fingering = shapes(c.form, tuning)[0],
        pitches = fingering
          ? sounding(tuning, fingering.frets, capo)
          : voicing(c.sound, 3);
      return [
        { pitches, seconds: c.seconds },
        ...(alternating ? [{ pitches: [], seconds: c.response }] : []),
      ];
    });
    const at = mixed
      ? performance.now()
      : await player.play(events, {
          plucked: true,
          livePitch: !alternating,
          quietResponses: alternating,
        });
    if (id !== generation.current) return;
    if (at === null) {
      cleanup();
      setPhase("idle");
      return;
    }
    capture.current = s.saveAudio ? audio.capture(at, total) : null;
    if (mixed && !capture.current) {
      cleanup();
      setPhase("idle");
      msg(
        "Enable recording in Settings and use a browser with audio capture support.",
      );
      return;
    }
    recordedMode.current = mode;
    setStart(at);
    tick(0);
    setPhase("running");
  }
  function finish(at: number) {
    const id = crypto.randomUUID(),
      end = Math.min(at, start + total * 1000),
      clipId =
        capture.current?.finish(
          start,
          end,
          { title: mode, exercise: "Sing and play", resultId: id },
          alternating ? [] : melody,
        ) ?? null;
    capture.current = null;
    cleanup();
    setPhase("idle");
    saveClip(clipId);
    recordActivity({
      kind: "Sing and play",
      topic: mode,
      sessionId: sessionId ?? null,
      assistance: "Exploration",
      detail:
        "Practiced " +
        Math.max(0, (end - start) / 1000).toFixed(1) +
        " seconds · " +
        bpm +
        " BPM · capo " +
        capo,
      correct: null,
      clip: clipId,
    });
    msg(
      clipId
        ? "Take finished. Review it and mark a moment below."
        : "Practice finished. No audio was captured.",
    );
  }
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    if (phase !== "running") return;
    const timer = setInterval(() => {
      const now = performance.now();
      if (now >= start + total * 1000) {
        clearInterval(timer);
        finishRef.current(now);
      } else tick(Math.max(0, (now - start) / 1000));
    }, 65);
    return () => clearInterval(timer);
  }, [phase, start, total]);
  useEffect(() => {
    if (phase === "running" && audio.state !== "active") {
      cleanupRef.current();
      setPhase("idle");
      msg("Microphone stopped. Start a new take when ready.");
    }
  }, [phase, audio.state]);
  const heard = input.midi,
    degree =
      heard === null ? -1 : tones(active.sound).indexOf(pc(Math.round(heard)));
  const melodyNow = melody.find(
    (x) => x.startTime <= elapsed && x.startTime + x.duration > elapsed,
  );
  return (
    <section className="panel music-panel">
      <button className="text-button" onClick={back}>
        Back to chord sheet
      </button>
      <h2>Sing & play</h2>
      {phase === "idle" && (
        <>
          <Choice
            label="Practice condition"
            value={mode}
            options={modes}
            onChange={select}
          />
          <label>
            Optional reference melody
            <select value={songId} onChange={(e) => chooseSong(e.target.value)}>
              <option value="">Chord progression only</option>
              {library.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.song.title} · {l.song.section}
                </option>
              ))}
            </select>
          </label>
          {song && (
            <label>
              Vocal octave
              <select value={octave} onChange={(e) => oct(+e.target.value)}>
                {[-1, 0, 1].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "Original" : n < 0 ? "Lower" : "Higher"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <p>
        {mixed
          ? "Record your voice and acoustic ukulele together. Vocal scoring is off for mixed sound."
          : alternating
            ? "Listen to each chord, then sing into the quiet response bar."
            : "Use headphones and sing without playing an acoustic instrument. Input may contain accompaniment bleed and is unscored."}
      </p>
      <p>
        {bpm} BPM · capo {capo} · {Math.round(total)} seconds.{" "}
        {song &&
          "The selected melody uses its own timeline starting at the first chord. Choose a matching snippet."}
      </p>
      {phase === "running" && (
        <div className="music-callout">
          <small>
            {elapsed.toFixed(1)}s · {active.section || "Progression"}
          </small>
          <h3>
            {symbol(active.form)} shape · sounds {symbol(active.sound)}
          </h3>
          <p>
            {chords[index + 1]
              ? "Up next · " + symbol(chords[index + 1].form)
              : "Final chord"}
            {melodyNow?.pitch && !alternating
              ? " · melody " + melodyNow.pitch.name
              : ""}
          </p>
          {!mixed && (
            <p>
              {!singing
                ? "Listen…"
                : heard === null
                  ? "Sing · waiting for clear input"
                  : (alternating ? "Heard " : "Provisional input ") +
                    note(heard, s.tuning, s.flats).name +
                    " · " +
                    (degree < 0
                      ? "color outside this chord"
                      : chordNames(active.sound)[degree] + " chord tone")}
            </p>
          )}
        </div>
      )}
      {total > 120 && (
        <p>
          Shorten the progression or increase the tempo to keep each take within
          two minutes.
        </p>
      )}
      <div className="report-actions">
        {phase === "idle" ? (
          <>
            <button
              className="primary"
              disabled={total > 120}
              onClick={() => void begin()}
            >
              Start take
            </button>
            <button
              className="soft"
              onClick={() =>
                void player.play([{ pitches: [first], seconds: 1 }])
              }
            >
              Hear {song ? "starting note" : "chord root"}
            </button>
          </>
        ) : phase === "preparing" ? (
          <button
            className="soft"
            onClick={() => {
              cleanup();
              setPhase("idle");
            }}
          >
            Cancel start
          </button>
        ) : (
          <button className="primary" onClick={() => finish(performance.now())}>
            Finish take
          </button>
        )}
        {phase === "idle" && player.start !== null && (
          <button className="soft" onClick={player.stop}>
            Stop sound
          </button>
        )}
      </div>
      {clip && (
        <PerformanceReview
          key={clip}
          id={clip}
          audio={audio}
          title={recordedMode.current}
          sessionId={sessionId}
          volume={s.volume}
        />
      )}
      <p role="status">{message || player.error}</p>
    </section>
  );
}
