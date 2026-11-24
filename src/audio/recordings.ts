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
    details: Pick<TakeInfo, "resultId" | "title" | "exercise">,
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
export const temporaryClip = (id: string) => fallback.has(id);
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
          const aligned = reference.flatMap((step) => {
            const start = step.startTime - trim,
              end = Math.min(duration, start + step.duration);
            const t = Math.max(0, start);
            return end > t
              ? [{ ...step, startTime: t, duration: end - t }]
              : [];
          });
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
