import { note } from "../core/music";
import type { Step } from "../songs/song";
export type ReviewMode = "voice" | "reference" | "together";
export interface TakeInfo {
  id: string;
  resultId: string;
  title: string;
  exercise: string;
  date: number;
  duration: number;
  reference: Step[];
  responseDelayMs?: number;
}
export interface Clip {
  info: TakeInfo;
  samples: Int16Array;
  rate: number;
}
export interface RecordingWindow {
  cancel(): void;
  finish(
    from: number,
    until: number,
    details: Pick<
      TakeInfo,
      "resultId" | "title" | "exercise" | "responseDelayMs"
    >,
    reference: Step[],
  ): string;
}
let opening: Promise<IDBDatabase> | undefined;
function database() {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("pitchroom-recordings", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("takes", { keyPath: "id" });
        req.result.createObjectStore("sound");
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    }).catch((e) => {
      opening = undefined;
      throw e;
    });
  return opening;
}
const fallback = new Map<string, Clip>();
const saving = new Map<string, Promise<void>>();
export const clipEvents = new EventTarget();
async function storeClip(clip: Clip) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["takes", "sound"], "readwrite");
    tx.objectStore("takes").put(clip.info);
    tx.objectStore("sound").put(
      { samples: clip.samples, rate: clip.rate },
      clip.info.id,
    );
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
function request<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function listClips() {
  let list: TakeInfo[] = [];
  try {
    const db = await database();
    list = await request(db.transaction("takes").objectStore("takes").getAll());
  } catch {
    /* Fall back to recordings retained in memory. */
  }
  return [...list, ...Array.from(fallback.values(), (c) => c.info)].sort(
    (a, b) => b.date - a.date,
  );
}
export async function loadClip(id: string): Promise<Clip> {
  await saving.get(id);
  const local = fallback.get(id);
  if (local) return local;
  const db = await database(),
    tx = db.transaction(["takes", "sound"]);
  const [info, audio] = await Promise.all([
    request(tx.objectStore("takes").get(id)),
    request(tx.objectStore("sound").get(id)),
  ]);
  if (!info || !audio) throw Error("No recording available for this take.");
  return { info, ...audio };
}
export function localWav(clip: Clip) {
  const buffer = new ArrayBuffer(44 + 2 * clip.samples.length),
    view = new DataView(buffer);
  function tag(at: number, value: string) {
    for (let i = 0; i < value.length; i++)
      view.setUint8(at + i, value.charCodeAt(i));
  }
  tag(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, clip.rate, true);
  view.setUint32(28, clip.rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, clip.samples.length * 2, true);
  clip.samples.forEach((value, i) => view.setInt16(44 + i * 2, value, true));
  return new Blob([buffer], { type: "audio/wav" });
}

export const temporaryClip = (id: string) => fallback.has(id);
// A short take should replay just the piece of the glide that the singer heard.
export function alignReference(
  steps: Step[],
  trim: number,
  duration: number,
): Step[] {
  return steps.flatMap((step) => {
    const start = step.startTime - trim,
      t = Math.max(0, start),
      end = Math.min(duration, start + step.duration);
    if (end <= t) return [];
    const clipped = { ...step, startTime: t, duration: end - t };
    if (
      !step.contour ||
      !step.pitch ||
      clipped.duration >= step.duration - 1e-9
    )
      return [clipped];
    const points = step.contour;
    const sample = (at: number) => {
      const i = points.findIndex((p) => p.at >= at);
      if (i < 0) return points[points.length - 1].midi;
      if (i === 0) return points[0].midi;
      const a = points[i - 1],
        b = points[i];
      return a.midi + ((b.midi - a.midi) * (at - a.at)) / (b.at - a.at);
    };
    const from = (t - start) / step.duration,
      until = (end - start) / step.duration,
      first = sample(from);
    clipped.contour = [
      { at: 0, midi: first },
      ...points
        .filter((p) => p.at > from && p.at < until)
        .map((p) => ({ ...p, at: (p.at - from) / (until - from) })),
      { at: 1, midi: sample(until) },
    ];
    clipped.pitch = {
      ...note(first),
      midi: first,
      frequency: step.pitch.frequency * 2 ** ((first - step.pitch.midi) / 12),
    };
    return [clipped];
  });
}
export function openWindow(
  ctx: AudioContext,
  source: MediaStreamAudioSourceNode,
  startMs: number,
  seconds: number,
): RecordingWindow {
  const rate = ctx.sampleRate;
  const first = Math.round(
    (ctx.currentTime + (startMs - performance.now()) / 1000) * rate,
  );
  const frame = (ms: number) =>
    first + Math.round(((ms - startMs) * rate) / 1000);
  const node = new AudioWorkletNode(ctx, "pitchroom-take", {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: { first, seconds: seconds + 0.25 },
  });
  source.connect(node);
  node.connect(ctx.destination);
  let done = false;
  function clean() {
    source.disconnect(node);
    node.disconnect();
    node.port.close();
  }
  return {
    cancel() {
      if (done) return;
      done = true;
      node.port.postMessage({ type: "discard" });
      clean();
    },
    finish(from, until, details, reference) {
      const id = crypto.randomUUID(),
        date = Date.now();
      if (done) return id;
      done = true;
      const promise = new Promise<Clip>((resolve, reject) => {
        const timer = setTimeout(() => {
          clean();
          reject(Error("Recording interrupted"));
        }, 2000);
        node.port.onmessage = ({ data }) => {
          clearTimeout(timer);
          clean();
          const samples: Int16Array = data.samples;
          if (!samples.length) {
            reject(Error("No audio captured"));
            return;
          }
          const duration = samples.length / rate,
            trim = (data.from - frame(from)) / rate;
          // The reference starts on the same exercise timeline as the microphone.
          const aligned = alignReference(reference, trim, duration);
          resolve({
            info: { ...details, id, date, duration, reference: aligned },
            samples,
            rate,
          });
        };
        node.port.postMessage({
          type: "finish",
          from: frame(from),
          until: frame(until),
        });
      })
        .then(async (clip) => {
          try {
            await storeClip(clip);
          } catch {
            fallback.set(id, clip);
          }
        })
        .catch(() => {})
        .finally(() => {
          saving.delete(id);
          clipEvents.dispatchEvent(new Event("change"));
        });
      saving.set(id, promise);
      return id;
    },
  };
}
