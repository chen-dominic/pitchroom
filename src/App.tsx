import { useEffect, useState, useCallback, useRef } from "react";
import {
  Activity,
  AudioLines,
  ListMusic,
  Piano,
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
import { Warmups, WarmupHistory } from "./ui/Warmups";
import { readWarmups, type WarmupSession } from "./core/warmups";
import { Training, TrainingHistory } from "./ui/Training";
import { ResponseDrill } from "./ui/ResponseDrill";
import {
  readAttempts,
  readSessions,
  saveAttempt,
  saveSession,
  type Attempt,
  type TrainingSession,
} from "./training/session";
import { AssessmentLab } from "./ui/AssessmentLab";
import { Musicianship } from "./ui/Musicianship";
import { MusicDrill } from "./ui/MusicDrill";
import { MusicProgress } from "./ui/MusicProgress";
const pages = [
  {
    name: "Training",
    icon: ListMusic,
    sub: "Listen, sing, and bring what you practice into a song.",
  },
  {
    name: "Musicianship",
    icon: Headphones,
    sub: "Explore what you hear, sing and play.",
  },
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
    name: "Warm-ups",
    icon: Piano,
    sub: "Follow a piano pattern at your own pace, in your own range.",
  },
  {
    name: "Vocal range",
    icon: AudioLines,
    sub: "Find the notes you can sing comfortably today.",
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
  const [page, go] = useState("Training"),
    [studioSong, setStudioSong] = useState<string>(),
    [labView, setLabView] = useState("hub"),
    [earMode, ear] = useState("Single note"),
    [sessions, setSessions] = useState(readSessions),
    [attempts, setAttempts] = useState(readAttempts),
    [open, menu] = useState(false),
    [s, prefs] = useState(getSettings),
    [rows, setRows] = useState(history),
    [takes, setTakes] = useState(readHolds),
    [warmups, setWarmups] = useState(readWarmups),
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
  const recordWarmup = useCallback((r: WarmupSession) => {
    if (!save("warmup." + r.id, r)) setStorageWarning(true);
    setWarmups((previous) => [r, ...previous]);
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
  const storeSession = useCallback((v: TrainingSession) => {
    if (!saveSession(v)) setStorageWarning(true);
    setSessions((prev) => [v, ...prev.filter((x) => x.id !== v.id)]);
  }, []);
  const storeAttempt = useCallback((a: Attempt) => {
    if (!saveAttempt(a)) setStorageWarning(true);
    setAttempts((prev) => [a, ...prev]);
  }, []);
  function navigate(i: string) {
    menu(false);
    setStudioSong(undefined);
    setLabView("hub");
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
          {pages.map(({ name, icon: Icon }) => (
            <button
              key={name}
              aria-current={page === name ? "page" : undefined}
              className={
                (page === name ? "current " : "") +
                (name === "Settings" ? "settings-nav" : "")
              }
              onClick={() => navigate(name)}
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
          <b>{page}</b>
          <div className="tuning">
            <SlidersHorizontal size={14} /> A4 = {s.tuning} Hz
          </div>
        </header>
        <main id="main">
          {page !== "Songs" && (
            <div className="page-heading">
              <div>
                <div className="eyebrow">
                  <span />
                  {page === "Live pitch"
                    ? "PITCH STUDIO"
                    : [
                          "Training",
                          "Practice",
                          "Ear training",
                          "Songs",
                          "Warm-ups",
                        ].includes(page)
                      ? "TRAINING ROOM"
                      : "PERSONAL STUDIO"}
                </div>
                <h1>{page}</h1>
                <p>{pages.find((p) => p.name === page)?.sub}</p>
              </div>
              {["Practice", "Live pitch", "Ear training"].includes(page) && (
                <MicButton audio={audio} device={s.device} />
              )}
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
          {page === "Training" ? (
            <Training
              audio={audio}
              s={s}
              sessions={sessions}
              attempts={attempts}
              rows={rows}
              onSession={storeSession}
              onAttempt={storeAttempt}
              record={record}
              recordSong={recordSong}
            />
          ) : page === "Musicianship" ? (
            <Musicianship
              audio={audio}
              s={s}
              onResult={recordSong}
              initialSong={studioSong}
            />
          ) : page === "Live pitch" ? (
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
          ) : page === "Practice" || page === "Ear training" ? (
            <>
              {page === "Ear training" && (
                <div className="report-actions ear-modes">
                  {["Single note", "Melodic imitation", "Musical ear"].map(
                    (m) => (
                      <button
                        className="soft"
                        key={m}
                        aria-pressed={earMode === m}
                        onClick={() => ear(m)}
                      >
                        {m}
                      </button>
                    ),
                  )}
                </div>
              )}
              {page === "Ear training" && earMode === "Musical ear" ? (
                <MusicDrill audio={audio} s={s} />
              ) : page === "Ear training" && earMode === "Melodic imitation" ? (
                <ResponseDrill
                  skill="melody"
                  audio={audio}
                  s={s}
                  easy={false}
                  onSave={storeAttempt}
                />
              ) : (
                <Exercise
                  key={page}
                  blind={page === "Ear training"}
                  audio={audio}
                  s={s}
                  play={play}
                  record={record}
                />
              )}
            </>
          ) : page === "Songs" ? (
            <Songs
              audio={audio}
              s={s}
              onResult={recordSong}
              workshop={(id) => {
                navigate("Musicianship");
                setStudioSong(id);
              }}
            />
          ) : page === "Warm-ups" ? (
            <Warmups
              audio={audio}
              s={s}
              sessions={warmups}
              onComplete={recordWarmup}
            />
          ) : page === "Vocal range" ? (
            <AssessmentLab
              audio={audio}
              s={s}
              apply={update}
              startView={labView}
              transitions={
                <ResponseDrill
                  skill="coord"
                  s={s}
                  audio={audio}
                  easy={false}
                  onSave={storeAttempt}
                />
              }
            />
          ) : page === "Progress" ? (
            <>
              {(rows.length > 0 ||
                (!takes.length &&
                  !songResults.length &&
                  !warmups.length &&
                  !sessions.length &&
                  !attempts.length)) && (
                <Progress rows={rows} start={() => navigate("Practice")} />
              )}
              <section className="panel stats">
                <h2>Vocal assessments</h2>
                <p>
                  Review your note-by-note evidence and export a report for your
                  coach.
                </p>
                <div className="report-actions">
                  {[
                    ["Vocal profile", "profile"],
                    ["Coaching export", "export"],
                  ].map(([label, view]) => (
                    <button
                      className="soft"
                      key={view}
                      onClick={() => {
                        navigate("Vocal range");
                        setLabView(view);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </section>
              <MusicProgress s={s} />
              <TrainingHistory
                sessions={sessions}
                attempts={attempts}
                audio={audio}
                s={s}
              />
              <WarmupHistory sessions={warmups} s={s} />
              <RecordingHistory audio={audio} volume={s.volume} />
              <SongHistory results={songResults} />
              <Coaching
                sessions={sessions}
                attempts={attempts}
                warmups={warmups}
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
              {[
                "Training",
                "Musicianship",
                "Songs",
                "Warm-ups",
                "Vocal range",
              ].includes(page) && audio.state === "active" ? (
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
