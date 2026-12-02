import { useEffect, useMemo, useState } from "react";
import { parseSheet, plausibleKeys } from "../ukulele/sheet";
import {
  capoOptions,
  shapes,
  sounding,
  type Tuning,
} from "../ukulele/instrument";
import {
  roots,
  pitchName,
  pitchClass,
  symbol,
  transpose,
  voicing,
} from "../theory/music";
import { note } from "../core/music";
import { SingAndPlay } from "./SingAndPlay";
import { save } from "../core/store";
import { Choice, useTransport, type StudioProps } from "./MusicTools";
export function ChordSheet({
  audio,
  s,
  tuning,
  sessionId,
}: { sessionId?: string; tuning: Tuning } & StudioProps) {
  const [source, edit] = useState(() => {
      try {
        const v = JSON.parse(
          localStorage.getItem("pitchroom.sheet.v1") ?? "null",
        );
        if (v?.v === 1 && typeof v.text === "string") return v.text as string;
      } catch {
        /* Start with the example. */
      }
      return "Verse\nC:4  Am:4  F:4  G:4";
    }),
    [key, setKey] = useState("Unknown"),
    [minor, setMinor] = useState("major"),
    [shapeShift, shift] = useState(0),
    [capo, setCapo] = useState(0),
    [octave, setOctave] = useState(0),
    [bpm, tempo] = useState(84),
    [elapsed, tick] = useState(0),
    [warning, warn] = useState("");
  const [perform, work] = useState(false);
  const parsed = useMemo(() => {
    try {
      return { sheet: parseSheet(source), error: "" };
    } catch (e) {
      return { sheet: null, error: (e as Error).message };
    }
  }, [source]);
  const player = useTransport({ audio, s }),
    { start, stop } = player;
  useEffect(() => {
    stop();
  }, [source, shapeShift, capo, bpm, tuning, stop]);
  useEffect(() => {
    if (start === null) {
      tick(0);
      return;
    }
    const timer = setInterval(
      () => tick(Math.max(0, (performance.now() - start) / 1000)),
      90,
    );
    return () => clearInterval(timer);
  }, [start]);
  const sheet = parsed.sheet,
    changes = sheet?.changes ?? [],
    outputShift = shapeShift + capo;
  const keyLabel = (n: number) =>
    key === "Unknown"
      ? "Unknown"
      : pitchName(pitchClass(key) + n, true) + " " + minor;
  const options = useMemo(
    () =>
      parsed.sheet
        ? capoOptions(
            parsed.sheet.changes.map((e) => e.chord),
            shapeShift + capo,
            7,
            tuning,
          )
        : [],
    [parsed, shapeShift, capo, tuning],
  );
  const best = options[0];
  let remaining = elapsed;
  const current = changes.findIndex((e) => {
    remaining -= (e.beats * 60) / bpm;
    return remaining < 0;
  });
  if (perform && sheet)
    return (
      <SingAndPlay
        sessionId={sessionId}
        audio={audio}
        s={s}
        tuning={tuning}
        changes={changes}
        bpm={bpm}
        capo={capo}
        shift={shapeShift}
        back={() => work(false)}
      />
    );
  return (
    <section className="panel music-panel">
      <h2>Chord sheet & capo</h2>
      <p>
        Enter chords separated by spaces. Use [Am] inside lyrics, G:2 for two
        beats, or a heading like Verse x2 to repeat a section.
      </p>
      <label>
        Your chord sheet
        <textarea
          className="report-preview sheet-editor"
          value={source}
          onChange={(e) => {
            edit(e.target.value);
            warn(
              save("sheet.v1", { v: 1, text: e.target.value })
                ? ""
                : "This sheet is available for this visit only.",
            );
          }}
        />
      </label>
      {warning && <p>{warning}</p>}
      {parsed.error && <p role="status">{parsed.error}</p>}
      {sheet && (
        <>
          <div className="music-fields">
            <Choice
              label="Original key"
              value={key}
              options={["Unknown", ...roots]}
              onChange={setKey}
            />
            {key !== "Unknown" && (
              <Choice
                label="Key quality"
                value={minor}
                options={["major", "minor"]}
                onChange={setMinor}
              />
            )}
            <label>
              Shift chord shapes
              <select
                value={shapeShift}
                onChange={(e) => shift(+e.target.value)}
              >
                {Array.from({ length: 39 }, (_, i) => i - 19)
                  .concat(shapeShift)
                  .filter((n, i, a) => a.indexOf(n) === i)
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n > 0 ? "+" : ""}
                      {n} semitones
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Capo fret
              <select value={capo} onChange={(e) => setCapo(+e.target.value)}>
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
          </div>
          <p>
            Shape key · {keyLabel(shapeShift)}　Sounding key ·{" "}
            {keyLabel(outputShift)}
          </p>
          <pre className="sheet-output">{sheet.render(shapeShift)}</pre>
          <p>
            Sounds as{" "}
            {changes
              .slice(0, 12)
              .map((x) => symbol(transpose(x.chord, outputShift)))
              .join(" → ")}
            {changes.length > 12 ? " …" : ""}
          </p>
          <details>
            <summary>Possible keys in the original sheet</summary>
            {plausibleKeys(changes).map((k) => (
              <p key={k.root + k.mode}>
                <b>
                  {k.root} {k.mode}
                </b>{" "}
                · {k.compatible}/{changes.length} chords fit the scale,{" "}
                {k.tonics} tonic appearances, {k.cadences} dominant-to-tonic
                moves.
              </p>
            ))}
            <small>
              Relative major and minor share scale notes. Listen for where the
              phrase feels at home, then choose the original key above.
            </small>
          </details>
          {best && Number.isFinite(best.cost) && (
            <p>
              Easiest available shapes for this sounding key · capo {best.capo}{" "}
              · {best.forms.slice(0, 8).map(symbol).join("  ")}{" "}
              <button
                className="text-button"
                onClick={() => {
                  shift(outputShift - best.capo);
                  setCapo(best.capo);
                }}
              >
                Use shapes
              </button>
            </p>
          )}
          <label className="music-field">
            Tempo
            <select value={bpm} onChange={(e) => tempo(+e.target.value)}>
              {[60, 72, 84, 96, 108, 120].map((n) => (
                <option key={n} value={n}>
                  {n} BPM
                </option>
              ))}
            </select>
          </label>
          <div className="report-actions">
            <button
              className="primary"
              onClick={() => {
                if (start !== null) {
                  stop();
                  return;
                }
                void player.play(
                  changes.map((e) => {
                    const c = transpose(e.chord, shapeShift),
                      f = shapes(c, tuning)[0];
                    return {
                      pitches: f
                        ? sounding(tuning, f.frets, capo)
                        : voicing(transpose(c, capo), 3),
                      seconds: (e.beats * 60) / bpm,
                    };
                  }),
                  { plucked: true },
                );
              }}
            >
              {start === null ? "Play progression" : "Stop progression"}
            </button>
          </div>
          <button
            className="soft"
            onClick={() => {
              stop();
              work(true);
            }}
          >
            Open Sing & play
          </button>
          {start !== null && current >= 0 && (
            <p>
              Playing {symbol(transpose(changes[current].chord, outputShift))} ·{" "}
              {changes[current].section || "Progression"}{" "}
              {changes[current + 1]
                ? " · Next " +
                  symbol(transpose(changes[current + 1].chord, outputShift))
                : " · Last chord"}
            </p>
          )}
          <details>
            <summary>Try a vocal octave</summary>
            <p>
              A chord sheet alone cannot tell us the vocal range. For this
              example melody spanning G3–G4, adjust the shape shift and capo
              above, then choose where to sing.
            </p>
            <label>
              Vocal octave
              <select
                value={octave}
                onChange={(e) => setOctave(+e.target.value)}
              >
                <option value={0}>Original placement</option>
                <option value={-1}>One octave lower</option>
              </select>
            </label>
            <p>
              Example melody · {note(55 + outputShift + 12 * octave).name}–
              {note(67 + outputShift + 12 * octave).name}
            </p>
          </details>
        </>
      )}
      {player.error && <p role="alert">{player.error}</p>}
    </section>
  );
}
