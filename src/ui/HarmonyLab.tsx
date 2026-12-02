import { useState, useEffect } from "react";
import { Play, Square, Mic } from "lucide-react";
import {
  chordTypes,
  chordNames,
  diatonic,
  keyInfo,
  patterns,
  scientificName,
  pitchClass,
  relation,
  roman,
  roots,
  scale,
  symbol,
  tones,
  voicing,
  type Quality,
  type Mode,
} from "../theory/music";
import { shapes } from "../ukulele/instrument";
import {
  Choice,
  Diagram,
  Keyboard,
  useInput,
  useTransport,
  type StudioProps,
} from "./MusicTools";
import { note } from "../core/music";
const sounds = ["Chord", "Arpeggio", "Tonic drone", "Progression"] as const;
const experiments = [
  [
    "Find three homes",
    "Sing the root, third and fifth in turn. Replay the chord between notes.",
  ],
  [
    "Color the third",
    "Sing the major third and then lower it a semitone over a tonic drone. Which sounds brighter?",
  ],
  [
    "Let tension settle",
    "Sing degree four over the tonic chord. Step down to degree three and listen to the release.",
  ],
  [
    "Keep one note",
    "Hold the tonic as the chords change. Listen for the moments when your note feels settled or suspended.",
  ],
];
export function HarmonyLab(props: StudioProps) {
  const { audio, s } = props,
    transport = useTransport(props),
    input = useInput(props);
  const [tonic, key] = useState("C"),
    [mode, setMode] = useState<Mode>("major"),
    [degree, choose] = useState(0),
    [octave, setOctave] = useState(3),
    [inv, invert] = useState(0),
    [sound, setSound] = useState<(typeof sounds)[number]>("Chord"),
    [seconds, length] = useState(2),
    [volume, level] = useState(s.volume),
    [metro, click] = useState(false),
    [condition, listen] = useState("Listen, then sing"),
    [experiment, explore] = useState(0),
    [elapsed, tick] = useState(0);
  const [quality, qualityChange] = useState<Quality | null>(null),
    [playingGroup, group] = useState(false);
  const { stop, start } = transport;
  useEffect(() => {
    stop();
  }, [
    tonic,
    mode,
    degree,
    quality,
    octave,
    inv,
    sound,
    seconds,
    condition,
    volume,
    metro,
    stop,
  ]);
  useEffect(() => {
    if (start === null) {
      tick(0);
      return;
    }
    const id = setInterval(
      () => tick(Math.max(0, (performance.now() - start) / 1000)),
      60,
    );
    return () => clearInterval(id);
  }, [start]);
  const chords = diatonic(tonic, mode),
    progression = [0, 5, 3, 4],
    active =
      start !== null && playingGroup && sound === "Progression"
        ? progression[Math.floor(elapsed / seconds) % 4]
        : degree;
  if (quality !== null && sound !== "Progression")
    chords[degree] = { ...chords[degree], quality };
  const c = chords[active];
  const ns = scale(tonic, mode),
    info = keyInfo(tonic, mode),
    names = chordNames(c),
    shape = shapes(c, "High G")[0];
  const heard =
    audio.state === "active" && performance.now() >= audio.gatedUntil
      ? input.midi
      : null;
  const role = heard === null ? null : relation(heard, c, tonic, mode),
    withBacking = condition === "Sing with headphones";
  const play = () => {
    group(true);
    const indices =
      sound === "Progression"
        ? Array.from({ length: 12 }, (_, i) => progression[i % 4])
        : [degree];
    const events = indices.flatMap((i) => {
      const pitches = voicing(chords[i], octave, inv);
      if (sound === "Arpeggio")
        return pitches.map((m) => ({
          pitches: [m],
          seconds: seconds / pitches.length,
        }));
      return [
        {
          pitches:
            sound === "Tonic drone"
              ? [(octave + 1) * 12 + pitchClass(tonic)]
              : pitches,
          seconds,
        },
      ];
    });
    void transport.play(events, {
      volume,
      beatSeconds: metro ? 0.5 : undefined,
      livePitch: withBacking,
    });
  };
  return (
    <div className="music-stack">
      <section className="panel music-panel">
        <h2>Harmony Lab</h2>
        <p>
          Choose a chord, hear its color, then sing one note into the space it
          leaves.
        </p>
        <div className="music-fields">
          <Choice
            label="Home note"
            value={tonic}
            options={roots}
            onChange={key}
          />
          <Choice
            label="Scale"
            value={mode}
            options={Object.keys(patterns) as Mode[]}
            onChange={setMode}
          />
        </div>
        <div className="chord-strip">
          {chords.map((ch, i) => (
            <button
              key={i}
              aria-pressed={active === i}
              onClick={() => {
                choose(i);
                qualityChange(null);
                if (sound === "Progression") setSound("Chord");
              }}
            >
              <small>{roman(ch, tonic, mode)}</small>
              <b>{symbol(ch)}</b>
            </button>
          ))}
        </div>
        <div className="music-columns">
          <div>
            <h3>
              {symbol(c)} <small>· {names.join(" · ")}</small>
            </h3>
            <Keyboard
              base={(octave + 1) * 12}
              labels={new Map(ns.map((n) => [n.pc, n.name]))}
              selected={tones(c)}
              live={heard}
              play={(m) => {
                stop();
                group(false);
                void transport.play([{ pitches: [m], seconds: 0.8 }]);
              }}
            />
            <p>
              {tonic} {mode} · {ns.map((n) => n.name).join("  ")}
              <br />
              Relative key · {info.relative}
            </p>
          </div>
          {shape && (
            <figure>
              <Diagram frets={shape.frets} />
              <figcaption>High-G ukulele</figcaption>
            </figure>
          )}
        </div>
        <div className="music-fields">
          <Choice
            label="Sound"
            value={sound}
            options={sounds}
            onChange={setSound}
          />
          <Choice
            label="Sing"
            value={condition}
            options={["Listen, then sing", "Sing with headphones"]}
            onChange={listen}
          />
        </div>
        <details>
          <summary>Playback settings</summary>
          <div className="music-fields">
            <label>
              Inversion
              <select value={inv} onChange={(e) => invert(+e.target.value)}>
                {[
                  "Root position",
                  "First inversion",
                  "Second inversion",
                  "Third inversion",
                ]
                  .slice(0, tones(c).length)
                  .map((x, i) => (
                    <option key={x} value={i}>
                      {x}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Playback octave
              <select
                value={octave}
                onChange={(e) => setOctave(+e.target.value)}
              >
                {[2, 3, 4, 5].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Seconds per chord
              <select value={seconds} onChange={(e) => length(+e.target.value)}>
                {[1, 2, 4, 8, 16].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Volume
              <input
                aria-label="Reference volume"
                type="range"
                min="0"
                max="1"
                step=".05"
                value={volume}
                onChange={(e) => level(+e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={metro}
                onChange={(e) => click(e.target.checked)}
              />{" "}
              Metronome · 120 BPM
            </label>
          </div>
        </details>
        {sound !== "Progression" && (
          <label>
            Chord quality
            <select
              value={quality ?? "diatonic"}
              onChange={(e) =>
                qualityChange(
                  e.target.value === "diatonic"
                    ? null
                    : (e.target.value as Quality),
                )
              }
            >
              <option value="diatonic">From this key</option>
              {Object.keys(chordTypes).map((q) => (
                <option key={q} value={q}>
                  {q || "major triad"}
                </option>
              ))}
            </select>
          </label>
        )}
        {sound === "Progression" && (
          <p>
            {progression.map((i) => symbol(chords[i])).join(" → ")} · three
            passes
          </p>
        )}
        <div className="report-actions">
          <button className="primary" onClick={start === null ? play : stop}>
            {start === null ? <Play /> : <Square />}
            {start === null ? "Hear " + sound.toLowerCase() : "Stop sound"}
          </button>
          <button
            className="soft"
            onClick={() =>
              audio.state === "active" ? audio.stop() : void input.enable()
            }
          >
            <Mic />
            {audio.state === "active" ? "Stop microphone" : "Enable microphone"}
          </button>
        </div>
        {transport.error && <p role="alert">{transport.error}</p>}
      </section>
      <section className="panel music-panel">
        <h2>{withBacking ? "Dominant input pitch" : "Your sung note"}</h2>
        {withBacking && (
          <p>
            Use headphones and sing without an acoustic instrument. Speaker or
            string pickup can dominate the reading. Accompanied input is
            provisional and unscored.
          </p>
        )}
        {role && heard !== null ? (
          <>
            <h3>
              {scientificName(heard, role.name)}
              <small>
                {" "}
                · {Math.round((heard - Math.round(heard)) * 100)} ¢
              </small>
            </h3>
            <b>
              {role.title}
              {role.degree ? " · scale degree " + role.degree : ""}
            </b>
            <p>{role.detail}</p>
          </>
        ) : (
          <p>
            {audio.state !== "active"
              ? "Enable the microphone to explore your voice against this chord."
              : !withBacking && performance.now() < audio.gatedUntil
                ? "Listen to the reference. Sing after it fades."
                : "Waiting for a clear, steady pitch."}
          </p>
        )}
      </section>
      <section className="panel music-panel">
        <h2>Try an experiment</h2>
        <div className="music-chips">
          {experiments.map(([title], i) => (
            <button
              className="soft"
              key={title}
              aria-pressed={experiment === i}
              onClick={() => {
                explore(i);
                choose(0);
                qualityChange(null);
                setMode("major");
                setSound(
                  i === 1 ? "Tonic drone" : i === 3 ? "Progression" : "Chord",
                );
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <p>{experiments[experiment][1]}</p>
        <small>
          Home note ·{" "}
          {
            note(
              (octave + 1) * 12 + pitchClass(tonic),
              s.tuning,
              tonic.includes("♭"),
            ).name
          }
        </small>
      </section>
    </div>
  );
}
