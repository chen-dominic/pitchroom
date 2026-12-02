import { practiceFocus, type Activity } from "../musicianship/activity";
import { median, type PracticeSession } from "../core/music";
import { save, type Settings } from "../core/store";
import type { attackMeasurement, recallScore, SungNote } from "./analysis";

export const skills = {
  intervalListen: {
    title: "Interval recognition",
    purpose: "Hear the distance and direction between two notes.",
    cue: "Listen before choosing your answer.",
    avoid: "Replay the same round to learn the interval.",
  },
  intervalSing: {
    title: "Interval reproduction",
    purpose: "Find a target from a starting pitch.",
    cue: "Listen, imagine the interval and sing.",
    avoid: "Choose a comfortable pitch range.",
  },
  chordTone: {
    title: "Chord-tone singing",
    purpose: "Hear a particular voice within a chord.",
    cue: "Sing the requested chord tone after the chord fades.",
    avoid: "Use a comfortable octave.",
  },
  chordListen: {
    title: "Chord recognition",
    purpose: "Compare how chord qualities sound.",
    cue: "Listen for the sound of the third.",
    avoid: "You can do this round with your microphone off.",
  },
  degreeListen: {
    title: "Scale-degree listening",
    purpose: "Identify a note relative to home.",
    cue: "Listen for the tonic first.",
    avoid: "You can take as much time as you need.",
  },
  theory: {
    title: "Music theory lesson",
    purpose: "Connect a sound with its musical meaning.",
    cue: "Explore the examples and try the check.",
    avoid: "Return to any lesson when you like.",
  },
  uke: {
    title: "Ukulele application",
    purpose: "Find playable shapes for a progression.",
    cue: "Explore a shape and its sounding notes.",
    avoid: "Play one string at a time when tuning.",
  },
  arrangement: {
    title: "Song arrangement",
    purpose: "Choose a key and vocal octave for a song.",
    cue: "Compare placements for a familiar phrase.",
    avoid: "Choose a comfortable placement.",
  },
  hum: {
    title: "Gentle hum",
    purpose: "Connect adjacent notes on one easy breath.",
    cue: "Listen, then hum the phrase on mm. Listen for an even sound across the turn.",
    avoid: "Keep the volume conversational. Release the hum between phrases.",
  },
  ear: {
    title: "Blind pitch matching",
    purpose: "Connect a sound you hear to the first note you sing.",
    cue: "Listen, imagine the sound again, then sing it on oo.",
    avoid:
      "Give yourself a moment to hear the note internally before searching for it.",
  },
  attack: {
    title: "Clean note attacks",
    purpose: "Land on a chosen note with intention.",
    cue: "Listen to the reference, then begin on oo as the count reaches Sing. Keep the vowel steady for the length you heard.",
    avoid:
      "Keep the start easy. Save deliberate scoops for an expressive phrase.",
  },
  coord: {
    title: "Falsetto & register transitions",
    purpose: "Explore how a short phrase feels as it changes direction.",
    cue: "Follow the reference on a light brr or oo. Notice where a lighter sound feels comfortable.",
    avoid: "Let the sound change freely. Stop if it feels uncomfortable.",
  },
  control: {
    title: "Steady vowel",
    purpose: "Listen to how pitch changes over a held vowel.",
    cue: "After the cue, hold oo at an easy volume for three seconds. Breathe when you need to.",
    avoid:
      "Let natural vibrato happen. Pitch spread can include intentional movement.",
  },
  melody: {
    title: "Melodic imitation",
    purpose: "Remember a musical shape and sing it back by ear.",
    cue: "Listen to the whole phrase. Imagine its first note, then sing it back on a syllable you like.",
    avoid: "Wait for the singing cue before starting.",
  },
  song: {
    title: "Song application",
    purpose: "Carry the sound you practiced into music you enjoy.",
    cue: "Choose a comfortable phrase. Listen, then sing it with your own phrasing.",
    avoid: "Transpose or leave out a high phrase if it feels effortful.",
  },
};
export type Skill = keyof typeof skills;
export const focuses = [
  "Balanced development",
  "Pitch accuracy",
  "Ear-to-voice coordination",
  "Register coordination",
  "Vocal stability",
  "Musical expression",
  "Quiet practice",
  "Relative pitch",
  "Harmony",
  "Musical ear",
  "Listening only",
  "Ukulele and singing",
  "Music theory",
  "Song arrangement",
] as const;
export type Focus = (typeof focuses)[number];
const orders: Record<Focus, Skill[]> = {
  "Balanced development": ["hum", "ear", "attack", "coord", "melody", "song"],
  "Pitch accuracy": ["hum", "attack", "ear", "control", "song"],
  "Ear-to-voice coordination": ["hum", "ear", "melody", "attack", "melody"],
  "Register coordination": ["hum", "coord", "control", "coord", "song"],
  "Vocal stability": ["hum", "control", "attack", "control", "melody"],
  "Musical expression": ["hum", "melody", "coord", "song"],
  "Quiet practice": ["hum", "ear", "attack", "melody"],
  "Relative pitch": ["hum", "intervalListen", "intervalSing", "melody"],
  Harmony: ["chordListen", "chordTone", "degreeListen", "song"],
  "Musical ear": ["hum", "intervalListen", "intervalSing", "chordTone", "song"],
  "Listening only": ["intervalListen", "chordListen", "degreeListen"],
  "Ukulele and singing": ["hum", "chordTone", "uke"],
  "Music theory": ["theory", "degreeListen", "chordListen"],
  "Song arrangement": ["hum", "arrangement", "song"],
};
export interface Block {
  skill: Skill;
  budget: number;
  elapsed: number;
  state: "ready" | "done" | "skipped";
  easy: boolean;
  summaries: string[];
}
export interface TrainingSession {
  v: 1;
  id: string;
  date: number;
  focus: Focus;
  minutes: number;
  melodyLevel?: number;
  cursor: number;
  finished: boolean;
  blocks: Block[];
  comfort: string;
  effort: string;
}
export interface Attempt {
  v: 1;
  id: string;
  date: number;
  sessionId?: string;
  skill: Skill;
  level: number;
  guided: boolean;
  mode: "recall" | "timed";
  tuning: number;
  tolerance: number;
  confidence: number;
  target: number[];
  sung: SungNote[];
  recall:
    | (Omit<NonNullable<ReturnType<typeof recallScore>>, "comparison"> & {
        comparison?: NonNullable<ReturnType<typeof recallScore>>["comparison"];
      })
    | null;
  attack: ReturnType<typeof attackMeasurement>;
  rhythm: number | null;
  timed: number | null;
  timingAdjustment?: import("../songs/scoring").TimingAdjustment;
  coverage: number | null;
  pace?: string;
  glide?: string;
  clip?: string | null;
  summary: string;
}
export function plannedSkills(focus: Focus, minutes: number) {
  const order = orders[focus];
  return minutes === 10 ? [order[0], order[1], order[order.length - 1]] : order;
}
export function createSession(
  focus: Focus,
  minutes: number,
  easy = false,
): TrainingSession {
  const selected = plannedSkills(focus, minutes);
  return {
    v: 1,
    id: crypto.randomUUID(),
    date: Date.now(),
    focus,
    minutes,
    cursor: 0,
    finished: false,
    comfort: "",
    effort: "",
    blocks: selected.map((skill) => ({
      skill,
      budget: (minutes * 60) / selected.length,
      elapsed: 0,
      state: "ready",
      easy,
      summaries: [],
    })),
  };
}
export function advance(
  session: TrainingSession,
  skip: boolean,
): TrainingSession {
  if (session.finished) return session;
  const cursor = session.cursor + 1;
  return {
    ...session,
    cursor,
    finished: cursor === session.blocks.length,
    blocks: session.blocks.map((b, i) =>
      i === session.cursor ? { ...b, state: skip ? "skipped" : "done" } : b,
    ),
  };
}
export function practiceSettings(s: Settings, easy: boolean, quiet: boolean) {
  if (!easy && !quiet) return s;
  const half = Math.min(3, Math.floor((s.high - s.low) / 2)),
    mid = Math.floor((s.high + s.low) / 2);
  return {
    ...s,
    low: mid - half,
    high: mid + half,
    volume: quiet ? s.volume * 0.55 : s.volume,
    auto: false,
  };
}
export const recommendationRules = {
  minRounds: 5,
  days: 14,
  errorCents: 50,
  comfortableSessions: 3,
};
export function recommend(
  rows: PracticeSession[],
  sessions: TrainingSession[],
  attempts: Attempt[],
  now = Date.now(),
  rules = recommendationRules,
  music: Activity[] = [],
): { focus: Focus; reason: string; easy: boolean; offerLevel: boolean } {
  const since = now - rules.days * 86400000;
  const recent = sessions
    .filter((s) => s.finished && s.date >= since)
    .sort((a, b) => b.date - a.date);
  if (recent[0]?.effort === "High" || recent[0]?.comfort === "Uncomfortable")
    return {
      focus: "Quiet practice",
      reason:
        "Your latest check-in reported effort or discomfort. Rest or choose a shorter, gentler session.",
      easy: true,
      offerLevel: false,
    };
  const blind = rows.filter(
    (r) => r.mode === "Ear training" && r.date >= since,
  );
  if (
    blind.length >= rules.minRounds &&
    median(blind.map((r) => Math.abs(r.first.cents))) >= rules.errorCents
  )
    return {
      focus: "Ear-to-voice coordination",
      reason: `Across ${blind.length} recent blind rounds, your median first landing was ${Math.round(median(blind.map((r) => Math.abs(r.first.cents))))} cents from the target. Try hearing the first note internally before singing.`,
      easy: false,
      offerLevel: false,
    };
  const musicAdvice = practiceFocus(music, since);
  if (musicAdvice) return { ...musicAdvice, easy: false, offerLevel: false };
  const goodSessions = new Set(
    recent
      .filter((s) => s.comfort === "Comfortable" && s.effort === "Low")
      .map((s) => s.id),
  );
  const wins = new Set(
    attempts
      .filter(
        (a) =>
          a.date >= since &&
          a.level === 1 &&
          !a.guided &&
          a.skill === "melody" &&
          a.mode === "recall" &&
          a.sessionId &&
          goodSessions.has(a.sessionId) &&
          (a.recall?.absolute ?? 0) >= 85,
      )
      .map((a) => a.sessionId),
  );
  return {
    focus: "Balanced development",
    reason:
      wins.size >= rules.comfortableSessions
        ? "You recalled short phrases accurately in several comfortable sessions. You can try a three-note phrase."
        : "A mix of listening, easy singing and song practice gives you a baseline across skills.",
    easy: false,
    offerLevel: wins.size >= rules.comfortableSessions,
  };
}
const prefix = "training.v1.";
export const saveSession = (s: TrainingSession) =>
  save(prefix + "session." + s.id, s);
export const saveAttempt = (a: Attempt) => save(prefix + "attempt." + a.id, a);
function readRecords<T>(type: string, valid: (r: T) => boolean): T[] {
  const rows: T[] = [];
  try {
    for (const key of Object.keys(localStorage).filter((k) =>
      k.startsWith("pitchroom." + prefix + type + "."),
    )) {
      try {
        const r = JSON.parse(localStorage.getItem(key) ?? "null");
        if (
          r?.v === 1 &&
          typeof r.id === "string" &&
          Number.isFinite(r.date) &&
          valid(r)
        )
          rows.push(r);
      } catch {
        /* Preserve other entries. */
      }
    }
  } catch {
    /* Storage may be disabled. */
  }
  return rows;
}
export const readSessions = () =>
  readRecords<TrainingSession>(
    "session",
    (r) =>
      focuses.includes(r.focus) &&
      Array.isArray(r.blocks) &&
      r.blocks.length > 0 &&
      Number.isInteger(r.cursor) &&
      r.cursor >= 0 &&
      (r.finished || r.cursor < r.blocks.length) &&
      r.blocks.every(
        (b) =>
          Object.hasOwn(skills, b.skill) &&
          Number.isFinite(b.elapsed) &&
          Number.isFinite(b.budget) &&
          Array.isArray(b.summaries),
      ),
  ).sort((a, b) => b.date - a.date);
export const readAttempts = () =>
  readRecords<Attempt>(
    "attempt",
    (r) =>
      Object.hasOwn(skills, r.skill) &&
      typeof r.summary === "string" &&
      Array.isArray(r.target) &&
      Array.isArray(r.sung),
  ).sort((a, b) => b.date - a.date);
