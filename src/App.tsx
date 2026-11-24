import { useEffect, useState, useCallback, useRef } from "react";
import {
  Activity,
  ChartNoAxesCombined,
  ChevronRight,
  Ear,
  Headphones,
  Mic,
  MicOff,
  Music2,
  PanelLeft,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { StudioAudio } from "./audio/input";
import { frequency, type PracticeSession } from "./core/music";
import {
  getSettings,
  history,
  save,
  type Settings as Preferences,
} from "./core/store";
import { Hold } from "./ui/Hold";
import { Coaching } from "./ui/Coaching";
import { readHolds, saveHold, type HoldTake } from "./core/holds";
import { Live, MicButton } from "./ui/Live";
import { Exercise } from "./ui/Exercise";
import { Progress } from "./ui/Progress";
import { Settings } from "./ui/Settings";
import { Songs } from "./ui/Songs";
import { RecordingHistory } from "./ui/TakePlayback";
import { SongHistory } from "./ui/SongHistory";
import { readSongResults, storeSongResult } from "./songs/storage";
import type { SongResult } from "./songs/scoring";
const pages = [
  {
    name: "Live pitch",
    icon: Activity,
    sub: "See where your voice lands, one note at a time.",
  },
  {
    name: "Practice",
    icon: Target,
    sub: "Build control by holding a steady pitch.",
  },
  {
    name: "Ear training",
    icon: Ear,
    sub: "Listen closely, then find the note with your voice.",
  },
  {
    name: "Songs",
    icon: Music2,
    sub: "Learn a phrase, find your key, and sing it through.",
  },
  {
    name: "Progress",
    icon: ChartNoAxesCombined,
    sub: "Revisit your sessions and see how your accuracy changes.",
  },
  {
    name: "Settings",
    icon: Settings2,
    sub: "Set up your audio, practice range, and studio.",
  },
];
const audio = new StudioAudio();
export default function App() {
  const [page, go] = useState(0),
    [open, menu] = useState(false),
    [s, prefs] = useState(getSettings),
    [rows, setRows] = useState(history),
    [takes, setTakes] = useState(readHolds),
    [songResults, setSongResults] = useState(readSongResults),
    [target, select] = useState(() => Math.min(s.high, s.low + 7)),
    [, refresh] = useState(0),
    [warning, warn] = useState(""),
    [storageWarning, setStorageWarning] = useState(false);
  const rowsRef = useRef(rows);
  useEffect(() => {
    audio.onState = () => refresh((n) => n + 1);
    const stop = () => audio.dispose();
    window.addEventListener("pagehide", stop);
    return () => {
      audio.onState = () => {};
      audio.dispose();
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  useEffect(() => {
    audio.confidence = s.confidence;
    document.documentElement.dataset.theme = s.dark ? "dark" : "light";
  }, [s]);
  function update(v: Partial<Preferences>) {
    if (v.device !== undefined) audio.stop();
    const next = { ...s, ...v };
    prefs(next);
    setStorageWarning(!save("settings", next));
  }
  const record = useCallback((r: PracticeSession) => {
    const next = [r, ...rowsRef.current.filter((x) => x.id !== r.id)];
    rowsRef.current = next;
    setRows(next);
    setStorageWarning(!save("history", next));
  }, []);
  const recordTake = useCallback((take: HoldTake) => {
    const saved = saveHold(take);
    setTakes((previous) => [take, ...previous]);
    if (!saved) setStorageWarning(true);
  }, []);
  const recordSong = useCallback((result: SongResult) => {
    const saved = storeSongResult(result);
    setSongResults((previous) => [result, ...previous]);
    if (!saved) setStorageWarning(true);
  }, []);
  const play = useCallback(
    async (n: number, sustain = false) => {
      try {
        await audio.play(frequency(n, s.tuning), s.volume, sustain);
        warn("");
        return true;
      } catch {
        warn(
          "Audio playback failed. Check your output device and try playing again.",
        );
        return false;
      }
    },
    [s.tuning, s.volume],
  );
  function navigate(i: number) {
    menu(false);
    go(i);
    window.scrollTo(0, 0);
  }
  const micText = {
    active: "Microphone on",
    requesting: "Requesting access",
    inactive: "Microphone off",
    denied: "Access denied",
    error: "Input error",
  }[audio.state];
  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      {open && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => menu(false)}
        />
      )}
      <aside className={"sidebar " + (open ? "open" : "")}>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          Pitchroom
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav>
          {pages.map(({ name, icon: Icon }, i) => (
            <button
              key={name}
              aria-current={page === i ? "page" : undefined}
              className={
                (page === i ? "current " : "") + (i === 5 ? "settings-nav" : "")
              }
              onClick={() => navigate(i)}
            >
              <Icon size={19} />
              {name}
            </button>
          ))}
        </nav>
        <div className="local">
          <div className="local-icon">
            <Headphones size={19} />
          </div>
          <div>
            <b>Personal studio</b>
            <small>Local workspace</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => menu(!open)}
            aria-label="Open navigation"
          >
            <PanelLeft />
          </button>
          <span>Studio</span>
          <ChevronRight size={13} />
          <b>{pages[page].name}</b>
          <div className="tuning">
            <SlidersHorizontal size={14} /> A4 = {s.tuning} Hz
          </div>
        </header>
        <main id="main">
          {page !== 3 && (
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  <span />
                  {page === 0
                    ? "PITCH STUDIO"
                    : page >= 1 && page <= 3
                      ? "TRAINING ROOM"
                      : "PERSONAL STUDIO"}
                </div>
                <h1>{pages[page].name}</h1>
                <p>{pages[page].sub}</p>
              </div>
              {page <= 3 && <MicButton audio={audio} device={s.device} />}
            </div>
          )}
          {(audio.error || warning || storageWarning) && (
            <p role="alert" className="alert">
              {audio.error ||
                warning ||
                (storageWarning
                  ? "Browser storage is unavailable. Changes last for this visit."
                  : "")}
            </p>
          )}
          {page === 0 ? (
            <>
              <Live
                audio={audio}
                s={s}
                update={update}
                target={target}
                select={select}
                play={play}
              />
              <Hold
                key={target}
                audio={audio}
                target={target}
                settings={s}
                onTake={recordTake}
              />
            </>
          ) : page <= 2 ? (
            <Exercise
              key={page}
              blind={page === 2}
              audio={audio}
              s={s}
              play={play}
              record={record}
            />
          ) : page === 3 ? (
            <Songs audio={audio} s={s} onResult={recordSong} />
          ) : page === 4 ? (
            <>
              {(rows.length > 0 || (!takes.length && !songResults.length)) && (
                <Progress rows={rows} start={() => navigate(1)} />
              )}
              <RecordingHistory audio={audio} volume={s.volume} />
              <SongHistory results={songResults} />
              <Coaching
                songResults={songResults}
                rows={rows}
                takes={takes}
                settings={s}
              />
            </>
          ) : (
            <Settings s={s} update={update} />
          )}
          <footer>
            <span>
              {audio.state === "active" ? <Mic /> : <MicOff />}
              {page === 3 && audio.state === "active" ? (
                <button className="text-button" onClick={() => audio.stop()}>
                  Stop microphone
                </button>
              ) : (
                micText
              )}
            </span>
            <span>
              <ShieldCheck />
              On-device audio
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
