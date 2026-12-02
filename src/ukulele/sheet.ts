import {
  roots,
  scale,
  pitchClass,
  tones,
  chord,
  transpose,
  symbol,
  type Chord,
} from "../theory/music";
export interface Change {
  chord: Chord;
  beats: number;
  section: string;
}
interface Token {
  start: number;
  end: number;
  c: Chord;
}
export function parseSheet(source: string) {
  if (source.length > 12000)
    throw Error("Keep a sheet under 12,000 characters.");
  const changes: Change[] = [],
    tokens: Token[] = [];
  let pos = 0,
    section = "",
    times = 1,
    group: Change[] = [];
  function flush() {
    for (let i = 0; i < times; i++) changes.push(...group);
    group = [];
    if (changes.length > 256) throw Error("Use up to 256 chord changes.");
  }
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    const heading =
      /^\[?((?:verse|chorus|bridge|intro|outro|refrain)(?:\s+\d+)?)\]?(?:\s+[x×]([1-8]))?:?$/i.exec(
        trimmed,
      );
    if (heading) {
      flush();
      section = heading[1];
      times = Number(heading[2] ?? 1);
    } else if (trimmed) {
      const embedded = line.includes("[");
      const matches = embedded
        ? [...line.matchAll(/\[([^\]]+)\]/g)]
        : [...line.matchAll(/[^\s|,]+/g)];
      if (embedded && /[[\]]/.test(line.replace(/\[[^\[\]]+\]/g, "")))
        throw Error("Close each bracketed chord, for example [Am].");
      for (const m of matches) {
        const token = embedded ? m[1] : m[0],
          [name, duration, ...extra] = token.split(":");
        const beats = duration === undefined ? 4 : Number(duration);
        if (
          extra.length ||
          !Number.isFinite(beats) ||
          beats < 0.25 ||
          beats > 32
        )
          throw Error("Use 0.25–32 beats per chord, for example Am:2.");
        let c: Chord;
        try {
          c = chord(name);
        } catch {
          throw Error(
            "Could not read “" +
              token +
              "”. In a lyric line, put each chord in brackets, like [Am].",
          );
        }
        const start = pos + m.index! + (embedded ? 1 : 0);
        tokens.push({ start, end: start + name.length, c });
        group.push({ chord: c, beats, section });
      }
    }
    pos += line.length + 1;
  }
  flush();
  if (!changes.length) throw Error("Enter a chord progression to begin.");
  return {
    changes,
    render(shift: number) {
      let out = source;
      for (const t of [...tokens].reverse())
        out =
          out.slice(0, t.start) +
          symbol(transpose(t.c, shift)) +
          out.slice(t.end);
      return out;
    },
  };
}
export function plausibleKeys(changes: Change[]) {
  const candidates = roots.flatMap((root) =>
    (["major", "natural minor"] as const).map((mode) => {
      const tonic = pitchClass(root),
        key = scale(root, mode).map((n) => n.pc);
      let compatible = 0,
        tonics = 0,
        cadences = 0;
      changes.forEach(({ chord: c }, i) => {
        if (tones(c).every((n) => key.includes(n))) compatible++;
        if (c.root === tonic && c.quality === (mode === "major" ? "" : "m")) {
          tonics++;
          if (i && changes[i - 1].chord.root === (tonic + 7) % 12) cadences++;
        }
      });
      return {
        root,
        mode,
        compatible,
        tonics,
        cadences,
        score: compatible * 3 + Math.min(2, tonics) + cadences * 2,
      };
    }),
  );
  return candidates.sort((a, b) => b.score - a.score).slice(0, 3);
}
