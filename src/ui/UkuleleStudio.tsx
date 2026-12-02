import { useState } from "react";
import {
  Choice,
  Diagram,
  Keyboard,
  useInput,
  useTransport,
  type StudioProps,
} from "./MusicTools";
import {
  chordNames,
  chord,
  roots,
  pc,
  scale,
  tones,
  symbol,
  transpose,
} from "../theory/music";
import {
  fingering,
  librarySymbols,
  shapes,
  sounding,
  tunings,
  type Tuning,
} from "../ukulele/instrument";
import { PitchScale } from "./Tuner";
import { note } from "../core/music";
import { ChordSheet } from "./ChordSheet";
export function UkuleleStudio(props: StudioProps & { sessionId?: string }) {
  const [view, choose] = useState("Fretboard"),
    [tuning, tune] = useState<Tuning>("High G");
  return (
    <div className="music-stack">
      <section className="panel music-panel">
        <h2>Ukulele Studio</h2>
        <div className="music-fields">
          <Choice
            label="Tuning"
            value={tuning}
            options={["High G", "Low G"]}
            onChange={tune}
          />
          <div className="music-chips">
            {["Fretboard", "String tuner", "Chord sheet"].map((v) => (
              <button
                key={v}
                className="soft"
                aria-pressed={view === v}
                onClick={() => choose(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </section>
      {view === "Chord sheet" ? (
        <ChordSheet {...props} tuning={tuning} />
      ) : (
        <Instrument
          key={view + tuning}
          {...props}
          tuning={tuning}
          tuner={view === "String tuner"}
        />
      )}
    </div>
  );
}
function Instrument({
  audio,
  s,
  tuning,
  tuner,
}: StudioProps & { tuning: Tuning; tuner: boolean }) {
  const [name, setName] = useState("C"),
    [shape, select] = useState(0),
    [capo, setCapo] = useState(0),
    [tonic, key] = useState("C"),
    [string, pluck] = useState(0);
  const player = useTransport({ audio, s }),
    input = useInput({ audio, s });
  const c = chord(name),
    f = shapes(c, tuning)[shape],
    open = tunings[tuning],
    ns = f ? sounding(tuning, f.frets, capo) : [],
    sound = transpose(c, capo),
    names = chordNames(sound),
    scaleNotes = scale(tonic, "major").map((n) => n.pc);
  const hear = (notes: number[]) =>
    void player.play([{ pitches: notes, seconds: 1.4 }], { plucked: true });
  const m = input.midi,
    delta = m === null ? null : Math.round((m - open[string]) * 100);
  return (
    <section className="panel music-panel">
      {tuner ? (
        <>
          <h2>Tune one string</h2>
          <p>
            Remove the capo, select a string, then pluck that string alone after
            the reference fades.
          </p>
          <div className="music-chips">
            {open.map((m, i) => (
              <button
                className="soft"
                key={i}
                aria-pressed={string === i}
                onClick={() => {
                  pluck(i);
                  hear([m]);
                }}
              >
                {note(m).name}
              </button>
            ))}
          </div>
          <h3>Target {note(open[string]).name}</h3>
          <p>
            {delta === null
              ? "Waiting for one clear string"
              : note(m!, s.tuning, s.flats).name +
                " · " +
                (Math.abs(delta) <= 5
                  ? "In tune"
                  : delta < 0
                    ? "Tune up"
                    : "Tune down")}
          </p>
          <PitchScale cents={delta} bandCents={5} />
          <div className="report-actions">
            <button
              className="primary"
              onClick={() =>
                audio.state === "active" ? audio.stop() : void input.enable()
              }
            >
              {audio.state === "active" ? "Stop microphone" : "Start tuner"}
            </button>
            <button className="soft" onClick={() => hear([open[string]])}>
              Hear string
            </button>
          </div>
        </>
      ) : (
        <>
          <h2>Explore the fretboard</h2>
          <p>
            Read across each string. Tap a fret to hear it. The open high G sits
            above the C string.
          </p>
          <div className="music-fields">
            <Choice
              label="Chord shape"
              value={name}
              options={librarySymbols}
              onChange={(v) => {
                setName(v);
                select(0);
                player.stop();
              }}
            />
            <Choice
              label="Highlight major scale"
              value={tonic}
              options={roots}
              onChange={key}
            />
            <label>
              Capo fret
              <select value={capo} onChange={(e) => setCapo(+e.target.value)}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          <div
            className="fret-scroll"
            tabIndex={0}
            aria-label="Scrollable fretboard"
          >
            <table className="fretboard">
              <thead>
                <tr>
                  <th>String</th>
                  {Array.from({ length: 10 }, (_, fret) => (
                    <th key={fret}>
                      {fret === 0
                        ? capo
                          ? "Capo " + capo
                          : "Open"
                        : fret + capo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {open.map((m, i) => (
                  <tr key={m}>
                    <th>
                      {4 - i} · {note(m).name}
                    </th>
                    {Array.from({ length: 10 }, (_, fret) => {
                      const n = m + capo + fret,
                        p = pc(n),
                        role =
                          p === sound.root
                            ? "Root"
                            : tones(sound).includes(p)
                              ? "Chord"
                              : scaleNotes.includes(p)
                                ? "Scale"
                                : "";
                      return (
                        <td key={fret}>
                          <button
                            className={
                              role === "Root" || role === "Chord"
                                ? "chord-cell"
                                : ""
                            }
                            onClick={() => hear([n])}
                          >
                            {note(n, s.tuning, s.flats).name}
                            <small>{role || "·"}</small>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {f && (
            <>
              <div className="music-columns">
                <div>
                  <h3>
                    {symbol(c)} shape · sounds {symbol(sound)}
                  </h3>
                  <p>
                    {names.join(" · ")}
                    <br />
                    From G string to A string ·{" "}
                    {ns.map((m) => note(m, s.tuning, s.flats).name).join(" · ")}
                    <br />
                    Lowest sounding note · {note(Math.min(...ns)).name}
                  </p>
                  <Choice
                    label="Voicing"
                    value={String(shape + 1)}
                    options={shapes(c, tuning).map((_, i) => String(i + 1))}
                    onChange={(v) => select(+v - 1)}
                  />
                  <small>
                    {f.cost < 6
                      ? "Easy reach"
                      : f.cost < 9
                        ? "Moderate reach"
                        : "Wider reach"}{" "}
                    · diagram frets relative to capo
                  </small>
                </div>
                <figure>
                  <Diagram frets={f.frets} />
                  <figcaption>
                    {f.frets.map((n) => (n < 0 ? "×" : n)).join(" – ")}
                  </figcaption>
                </figure>
              </div>
              <Keyboard selected={tones(sound)} play={(n) => hear([n])} />
              <div className="report-actions">
                <button className="primary" onClick={() => hear(ns)}>
                  Hear chord
                </button>
                <button
                  className="soft"
                  onClick={() =>
                    void player.play(
                      ns.map((n) => ({ pitches: [n], seconds: 0.6 })),
                      { plucked: true },
                    )
                  }
                >
                  Hear each string
                </button>
              </div>
              <p>
                Hum one of these chord tones in an easy octave. Try the same
                note over another chord in Harmony Lab.
              </p>
            </>
          )}
          {f && (
            <details>
              <summary>Suggested fingering</summary>
              <p>
                Strings G–C–E–A ·{" "}
                {fingering(f.frets)
                  .fingers.map((n, i) =>
                    n ? "finger " + n : f.frets[i] < 0 ? "mute" : "open",
                  )
                  .join(" / ")}
                . Finger 1 is the index finger.
              </p>
              {fingering(f.frets).barres.map((b) => (
                <p key={b}>Barre · {b}</p>
              ))}
              <p>
                Doubled pitches ·{" "}
                {[...new Set(ns.map(pc))]
                  .filter((n) => ns.filter((m) => pc(m) === n).length > 1)
                  .map((n) => names[tones(sound).indexOf(n)])
                  .join(", ") || "none"}
              </p>
            </details>
          )}
        </>
      )}
      {player.start !== null && (
        <button className="text-button" onClick={player.stop}>
          Stop sound
        </button>
      )}
      {player.error && <p role="alert">{player.error}</p>}
    </section>
  );
}
