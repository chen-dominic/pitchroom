import { it, expect, vi, afterEach } from "vitest";
import { harmonyTracks } from "./harmony";
import { StudioAudio } from "./input";
import { frequency } from "../core/music";
it("uses one tuned track per concurrent voice, preserving rests and unequal chord sizes", () => {
  const { tracks, duration } = harmonyTracks(
    [
      { pitches: [48, 52, 55], seconds: 1 },
      { pitches: [], seconds: 0.5 },
      { pitches: [50], seconds: 2 },
    ],
    432,
  );
  expect(duration).toBe(3.5);
  expect(tracks).toHaveLength(3);
  expect(tracks[0][1].startTime).toBe(1.5);
  expect(tracks[1][0].pitch?.frequency).toBe(frequency(52, 432));
  expect(() => harmonyTracks([{ pitches: [NaN], seconds: 1 }], 440)).toThrow();
});
function mockContext(resume: () => Promise<void>) {
  const param = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    value: 1,
  });
  const osc = () => ({
    start: vi.fn(),
    stop: vi.fn(),
    frequency: param(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const gain = () => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() });
  const nodes: ReturnType<typeof osc>[] = [],
    gains: ReturnType<typeof gain>[] = [];
  class Context {
    state = "running";
    currentTime = 10;
    destination = {};
    resume = resume;
    createOscillator() {
      const n = osc();
      n.connect.mockImplementation((next) => next);
      nodes.push(n);
      return n;
    }
    createGain() {
      const n = gain();
      n.connect.mockImplementation((next) => next);
      gains.push(n);
      return n;
    }
  }
  vi.stubGlobal("AudioContext", Context);
  return { nodes, gains };
}
afterEach(() => vi.unstubAllGlobals());
it("starts chord voices together with normalized gain, gates reference decay and cancels every voice", async () => {
  const { nodes, gains } = mockContext(async () => {}),
    audio = new StudioAudio();
  const start = await audio.playHarmony(
    [{ pitches: [60, 64, 67], seconds: 2 }],
    440,
    0.5,
  );
  expect(start).not.toBeNull();
  expect(audio.gatedUntil).toBeCloseTo(start! + 2330);
  expect(nodes).toHaveLength(3);
  for (const n of nodes) expect(n.start).toHaveBeenCalledWith(10.035);
  for (const g of gains.slice(1))
    expect(g.gain.linearRampToValueAtTime.mock.calls[0][0]).toBeCloseTo(0.04);
  audio.stopReference();
  for (const n of nodes) expect(n.stop).toHaveBeenLastCalledWith(10.03);
  expect(audio.gatedUntil - performance.now()).toBeLessThanOrEqual(330);
});
it("gates every reference chord plus its tail and opens only in the alternating response windows", async () => {
  mockContext(async () => {});
  const audio = new StudioAudio();
  const t = (await audio.playHarmony(
    [
      { pitches: [60, 64, 67], seconds: 1 },
      { pitches: [], seconds: 2 },
      { pitches: [62, 65, 69], seconds: 1 },
      { pitches: [], seconds: 2 },
    ],
    440,
    0.5,
    { quietResponses: true },
  ))!;
  expect(
    [100, 1150, 1400, 3100, 4250, 4600].map((ms) => audio.canAnalyze(t + ms)),
  ).toEqual([false, false, true, false, false, true]);
  audio.stopReference();
  expect(audio.canAnalyze(t + 3100)).toBe(true);
});
it("cancels a stale resume and allows explicit headphone analysis", async () => {
  let resolve!: () => void;
  const { nodes } = mockContext(
    () =>
      new Promise<void>((r) => {
        resolve = r;
      }),
  );
  const audio = new StudioAudio();
  const promise = audio.playHarmony(
    [{ pitches: [60, 64], seconds: 1 }],
    440,
    0.5,
  );
  audio.stopReference();
  resolve();
  expect(await promise).toBeNull();
  expect(nodes).toHaveLength(0);
  const p = audio.playHarmony([{ pitches: [60, 64], seconds: 1 }], 440, 0.5, {
    livePitch: true,
  });
  resolve();
  expect(await p).toBe(audio.gatedUntil);
});
