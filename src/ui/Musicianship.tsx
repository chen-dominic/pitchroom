import { useState } from "react";
import "../musicianship.css";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Layers3,
  Guitar,
  Music2,
  Play,
} from "lucide-react";
import { lessons } from "../musicianship/lessons";
import { readActivity, recordActivity } from "../musicianship/activity";
import {
  Keyboard,
  Diagram,
  useTransport,
  type StudioProps,
} from "./MusicTools";
import {
  pc,
  circleOfFifths,
  keyInfo,
  pitchClass,
  scale,
} from "../theory/music";
import { HarmonyLab } from "./HarmonyLab";
import { UkuleleStudio } from "./UkuleleStudio";
import { SongWorkshop } from "./SongWorkshop";
import type { SongResult } from "../songs/scoring";
const areas = [
  {
    title: "Learn",
    desc: "Build your ear one concept at a time.",
    icon: BookOpen,
  },
  {
    title: "Harmony Lab",
    desc: "Hear where your voice sits inside a chord.",
    icon: Layers3,
  },
  {
    title: "Ukulele Studio",
    desc: "Explore strings, chord shapes and capo positions.",
    icon: Guitar,
  },
  {
    title: "Song Workshop",
    desc: "Find a placement for a song you want to sing.",
    icon: Music2,
  },
] as const;
export function Musicianship({
  audio,
  s,
  onResult,
  initialSong,
}: { onResult: (r: SongResult) => void; initialSong?: string } & StudioProps) {
  const [area, open] = useState<string>(initialSong ? "Song Workshop" : ""),
    [index, lesson] = useState(0);
  const rows = readActivity(),
    done = new Set(
      rows.filter((a) => a.kind === "Lesson" && a.correct).map((a) => a.topic),
    );
  const weak = rows.find(
      (a) => a.tryNumber === 1 && a.correct === false && a.kind !== "Lesson",
    ),
    related = weak?.kind.includes("interval")
      ? 2
      : weak?.kind.includes("chord")
        ? 4
        : weak?.kind.includes("degree")
          ? 1
          : -1;
  const next =
    related >= 0 && !done.has(lessons[related].title)
      ? related
      : Math.max(
          0,
          lessons.findIndex((l) => !done.has(l.title)),
        );
  if (area)
    return (
      <div className="music-stack">
        <button className="text-button music-back" onClick={() => open("")}>
          <ArrowLeft size={16} />
          Musicianship home
        </button>
        {area === "Learn" ? (
          <Learn
            key={index}
            audio={audio}
            s={s}
            index={index}
            change={lesson}
          />
        ) : area === "Harmony Lab" ? (
          <HarmonyLab audio={audio} s={s} />
        ) : area === "Ukulele Studio" ? (
          <UkuleleStudio audio={audio} s={s} />
        ) : (
          <SongWorkshop
            audio={audio}
            s={s}
            initial={initialSong}
            onResult={onResult}
          />
        )}
      </div>
    );
  return (
    <div className="music-stack">
      <section className="music-intro">
        <BookOpen size={28} />
        <div>
          <small>
            {done.size === lessons.length
              ? "Revisit a lesson"
              : "Recommended lesson"}{" "}
            · {next + 1} of {lessons.length}
          </small>
          <h2>{lessons[next].title}</h2>
          <p>
            {related === next
              ? "A recent ear-training answer makes this a good concept to revisit."
              : lessons[next].song}
          </p>
        </div>
        <button
          className="primary"
          onClick={() => {
            lesson(next);
            open("Learn");
          }}
        >
          Open lesson <ArrowRight size={15} />
        </button>
      </section>
      <div className="music-grid">
        {areas.map(({ title, desc, icon: Icon }) => (
          <button
            key={title}
            className="panel music-area"
            onClick={() => {
              lesson(next);
              open(title);
            }}
          >
            <Icon />
            <span>
              <b>{title}</b>
              <small>{desc}</small>
            </span>
            <ArrowRight size={17} />
          </button>
        ))}
      </div>
      <section className="panel music-panel">
        <h2>Recent activity</h2>
        {rows.length ? (
          rows.slice(0, 4).map((a) => (
            <p key={a.id}>
              <b>{a.topic}</b> · {a.kind}
              <br />
              <small>
                {new Date(a.date).toLocaleDateString()} · {a.detail}
              </small>
            </p>
          ))
        ) : (
          <p>Your first lesson check or ear-training round will appear here.</p>
        )}
      </section>
    </div>
  );
}
export function Learn({
  audio,
  s,
  index,
  change,
  sessionId,
}: StudioProps & {
  index: number;
  change: (i: number) => void;
  sessionId?: string;
}) {
  const l = lessons[index],
    player = useTransport({ audio, s }),
    [ex, choose] = useState(0),
    [answer, setAnswer] = useState<number | null>(null),
    [message, msg] = useState(""),
    [attempt, tryAgain] = useState(0),
    [round] = useState(() => crypto.randomUUID());
  const [circleKey, setCircleKey] = useState("C"),
    signature = keyInfo(circleKey, "major").signature ?? 0;
  const example = l.examples[ex],
    selected = [...new Set(example.groups.flat().map(pc))];
  return (
    <div className="music-stack">
      <section className="panel music-panel">
        <label>
          Learn · lesson {index + 1} of {lessons.length}
          <select value={index} onChange={(e) => change(+e.target.value)}>
            {lessons.map((l, i) => (
              <option key={l.title} value={i}>
                {i + 1}. {l.title}
              </option>
            ))}
          </select>
        </label>
        <h2>{l.title}</h2>
        <p>{l.intro}</p>
        <h3>Listen and explore</h3>
        <p>{l.explore}</p>
        <div className="music-chips">
          {l.examples.map((v, i) => (
            <button
              className="soft"
              aria-pressed={ex === i}
              key={v.label}
              onClick={() => {
                choose(i);
                void player.play(
                  v.groups.map((pitches) => ({
                    pitches,
                    seconds: v.groups.length > 4 ? 0.42 : 0.9,
                  })),
                );
              }}
            >
              <Play size={13} />
              {v.label}
            </button>
          ))}
        </div>
        <Keyboard
          base={12 * Math.floor(example.groups[0][0] / 12)}
          selected={selected}
          play={(m) => void player.play([{ pitches: [m], seconds: 0.75 }])}
        />
        {l.shape && <Diagram frets={l.shape} />}
        {player.start !== null && (
          <button className="text-button" onClick={player.stop}>
            Stop example
          </button>
        )}
        {player.error && <p role="alert">{player.error}</p>}
        {index === 1 && (
          <details>
            <summary>Explore the circle of fifths</summary>
            <p>
              Each step clockwise takes the tonic up a perfect fifth. Tap a key
              to hear its major scale.
            </p>
            <div className="music-chips">
              {circleOfFifths.map((root) => (
                <button
                  key={root}
                  className="soft"
                  aria-pressed={circleKey === root}
                  onClick={() => {
                    setCircleKey(root);
                    void player.play(
                      [...scale(root, "major").map((n) => n.offset), 12].map(
                        (n) => ({
                          pitches: [48 + pitchClass(root) + n],
                          seconds: 0.34,
                        }),
                      ),
                    );
                  }}
                >
                  {root}
                </button>
              ))}
            </div>
            <p>
              {circleKey} major ·{" "}
              {signature === 0
                ? "no sharps or flats"
                : Math.abs(signature) +
                  (signature > 0 ? " sharps" : " flats")}{" "}
              · relative {keyInfo(circleKey, "major").relative} · parallel{" "}
              {keyInfo(circleKey, "major").parallel}
            </p>
          </details>
        )}
        <div className="music-callout">
          <h3>In a song</h3>
          <p>{l.song}</p>
        </div>
      </section>
      <section className="panel music-panel">
        <h2>Check your ear and understanding</h2>
        <p>{l.question}</p>
        <div className="music-chips">
          {l.choices.map((v, i) => (
            <button
              key={v}
              className="soft"
              disabled={answer === l.answer}
              aria-pressed={answer === i}
              onClick={() => {
                setAnswer(i);
                tryAgain(attempt + 1);
                const saved = recordActivity({
                  kind: "Lesson",
                  sessionId: sessionId ?? null,
                  topic: l.title,
                  assistance: "Guided",
                  correct: i === l.answer,
                  detail: "Answer · " + v,
                  round,
                  tryNumber: attempt + 1,
                });
                msg(
                  (i === l.answer
                    ? l.why
                    : "Listen to the examples and try again.") +
                    (saved ? "" : " · Saved for this visit only."),
                );
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <p role="status">{message}</p>
        {answer === l.answer && index < lessons.length - 1 && (
          <button className="primary" onClick={() => change(index + 1)}>
            Next lesson <ArrowRight size={15} />
          </button>
        )}
      </section>
    </div>
  );
}
