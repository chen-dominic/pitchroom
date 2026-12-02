import {
  openWindow,
  type Clip,
  type RecordingWindow,
  type ReviewMode,
} from "./recordings";
import type { Step } from "../songs/song";
import { harmonyTracks, type HarmonyEvent } from "./harmony";
import { PitchDetector } from "pitchy";
import { median, type PitchObservation } from "../core/music";

export type MicState =
  | "inactive"
  | "requesting"
  | "active"
  | "denied"
  | "error";
export class PitchFilter {
  private recent: number[] = [];
  private last: number | null = null;
  private jump: number | null = null;
  reset() {
    this.recent = [];
    this.last = null;
    this.jump = null;
  }
  update(
    hz: number,
    clarity: number,
    rms: number,
    threshold: number,
  ): number | null {
    if (
      !Number.isFinite(hz) ||
      hz < 55 ||
      hz > 1500 ||
      rms < 0.006 ||
      clarity < threshold
    ) {
      this.reset();
      return null;
    }
    if (this.last !== null && Math.abs(12 * Math.log2(hz / this.last)) > 6) {
      if (
        this.jump === null ||
        Math.abs(12 * Math.log2(hz / this.jump)) > 0.7
      ) {
        this.jump = hz;
        return null;
      }
      this.recent = [];
    }
    this.jump = null;
    this.recent.push(hz);
    if (this.recent.length > 3) this.recent.shift();
    this.last = median(this.recent);
    return this.recent.length >= 2 ? this.last : null;
  }
}
export class StudioAudio {
  state: MicState = "inactive";
  error = "";
  history: PitchObservation[] = [];
  listeners = new Set<(o: PitchObservation) => void>();
  onState = () => {};
  confidence = 0.93;
  private stream?: MediaStream;
  private input?: AudioContext;
  private micSource?: MediaStreamAudioSourceNode;
  private captureReady = false;
  private output?: AudioContext;
  private releaseTone?: () => void;
  private frame = 0;
  private token = 0;
  private playId = 0;
  gatedUntil = 0;
  private referenceWindows: { start: number; end: number }[] = [];
  canAnalyze(time: number) {
    return (
      time >= this.gatedUntil &&
      !this.referenceWindows.some((w) => time >= w.start && time < w.end)
    );
  }
  private emit(o: PitchObservation) {
    this.history.push(o);
    while (this.history.length && this.history[0].time < o.time - 12500)
      this.history.shift();
    this.listeners.forEach((f) => f(o));
  }
  async start(device: string) {
    if (this.state === "active") return true;
    this.stop();
    const token = this.token;
    this.state = "requesting";
    this.error = "";
    this.onState();
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error(
          "Open this studio on localhost or HTTPS to use a microphone.",
        );
      const ctx = new AudioContext({ latencyHint: "interactive" });
      this.input = ctx;
      await ctx.resume();
      if (token !== this.token) return false;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: device ? { exact: device } : undefined,
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (token !== this.token) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      this.stream = stream;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.micSource.connect(analyser);
      try {
        await ctx.audioWorklet.addModule("/take-capture.js");
        if (token !== this.token) return false;
        this.captureReady = true;
      } catch {
        if (token !== this.token) return false;
      }
      const data = new Float32Array(analyser.fftSize),
        detector = PitchDetector.forFloat32Array(data.length),
        filter = new PitchFilter();
      stream.getAudioTracks()[0].onended = () => {
        this.stop();
        this.error =
          "The microphone disconnected. Select an input in Settings and try again.";
        this.state = "error";
        this.onState();
      };
      let last = 0;
      const loop = (time: number) => {
        if (token !== this.token) return;
        if (time - last >= 27) {
          last = time;
          analyser.getFloatTimeDomainData(data);
          let energy = 0;
          for (const x of data) energy += x * x;
          const rms = Math.sqrt(energy / data.length);
          const [hz, clarity] =
            this.canAnalyze(time) && rms >= 0.006
              ? detector.findPitch(data, ctx.sampleRate)
              : [0, 0];
          this.emit({
            time,
            rawHz: Number.isFinite(hz) && hz > 0 ? hz : null,
            rms,
            hz: filter.update(hz, clarity, rms, this.confidence),
            clarity,
          });
        }
        this.frame = requestAnimationFrame(loop);
      };
      this.state = "active";
      this.onState();
      this.frame = requestAnimationFrame(loop);
      return true;
    } catch (e) {
      if (token !== this.token) return false;
      this.stop();
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      this.state = denied ? "denied" : "error";
      this.error = denied
        ? "Microphone access was denied. Allow it in your browser’s site settings, then try again."
        : e instanceof Error
          ? e.message
          : "The microphone could not start.";
      this.onState();
      return false;
    }
  }
  inputDevice() {
    return this.stream?.getAudioTracks()[0]?.getSettings().deviceId ?? "";
  }
  inputConditions() {
    const track = this.stream?.getAudioTracks()[0]?.getSettings();
    return {
      sampleRateHz: this.input?.sampleRate ?? null,
      echoCancellation: track?.echoCancellation ?? null,
      noiseSuppression: track?.noiseSuppression ?? null,
      autoGainControl: track?.autoGainControl ?? null,
    };
  }
  stop() {
    this.stopReference();
    this.token++;
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = undefined;
    this.captureReady = false;
    this.micSource = undefined;
    if (this.input && this.input.state !== "closed")
      void this.input.close().catch(() => {});
    this.input = undefined;
    this.history = [];
    this.state = "inactive";
    this.error = "";
    this.emit({ time: performance.now(), hz: null, clarity: 0 });
    this.onState();
  }
  stopReference() {
    this.referenceWindows = [];
    // Invalidate a press even if its AudioContext is still resuming.
    this.playId++;
    this.releaseTone?.();
    this.releaseTone = undefined;
  }
  private playbackContext() {
    let ctx = this.input;
    if (ctx?.state !== "running") {
      if (!this.output || this.output.state === "closed")
        this.output = new AudioContext();
      ctx = this.output;
    }
    return ctx;
  }
  capture(start: number, seconds: number): RecordingWindow | null {
    if (!this.captureReady || !this.input || !this.micSource) return null;
    try {
      return openWindow(this.input, this.micSource, start, seconds);
    } catch {
      return null;
    }
  }
  playHarmony(
    events: HarmonyEvent[],
    tuning: number,
    volume: number,
    options: {
      beatSeconds?: number;
      livePitch?: boolean;
      plucked?: boolean;
      quietResponses?: boolean;
      ended?: () => void;
    } = {},
  ) {
    const { tracks, duration } = harmonyTracks(events, tuning);
    if (!duration) {
      this.stopReference();
      return Promise.resolve(null);
    }
    return this.playTrack(tracks[0], volume, duration, {
      ...options,
      additionalTracks: tracks.slice(1),
      headroom: tracks.length,
    });
  }
  async playPhrase(steps: Step[], volume: number) {
    const end = steps.at(-1)!;
    return this.playTrack(steps, volume, end.startTime + end.duration);
  }
  playWarmup(
    steps: Step[],
    duration: number,
    volume: number,
    beatSeconds: number,
    metronome: boolean,
    livePitch: boolean,
  ) {
    return this.playTrack(steps, volume, duration, {
      beatSeconds: metronome ? beatSeconds : undefined,
      livePitch,
    });
  }
  review(
    clip: Clip,
    mode: ReviewMode,
    volume: number,
    ended: () => void,
    compensate = true,
  ) {
    const ready = this.playTrack(
      mode === "voice"
        ? []
        : clip.info.reference.map((step) => ({
            ...step,
            startTime:
              step.startTime +
              (compensate ? (clip.info.responseDelayMs ?? 0) / 1000 : 0),
          })),
      volume * (mode === "together" ? 0.55 : 1),
      clip.info.duration,
      { voice: mode === "reference" ? undefined : clip, ended },
    );
    const id = this.playId;
    return {
      ready,
      stop: () => {
        if (id === this.playId) this.stopReference();
      },
    };
  }
  private async playTrack(
    steps: Step[],
    volume: number,
    duration: number,
    {
      voice,
      ended,
      beatSeconds,
      livePitch,
      quietResponses = false,
      additionalTracks = [],
      headroom = 1,
      plucked = false,
    }: {
      quietResponses?: boolean;
      additionalTracks?: Step[][];
      headroom?: number;
      plucked?: boolean;
      voice?: Clip;
      ended?: () => void;
      beatSeconds?: number;
      livePitch?: boolean;
    } = {},
  ) {
    this.stopReference();
    const id = this.playId,
      ctx = this.playbackContext();
    await ctx.resume();
    if (id !== this.playId) return null;
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const voices = [steps, ...additionalTracks].map((track) => ({
      track,
      osc: ctx.createOscillator(),
      envelope: ctx.createGain(),
    }));
    const start = ctx.currentTime + 0.035,
      startMs = performance.now() + 35;
    let recorded: AudioBufferSourceNode | undefined;
    if (voice) {
      const buffer = ctx.createBuffer(1, voice.samples.length, voice.rate),
        channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++)
        channel[i] = voice.samples[i] / 32768;
      recorded = ctx.createBufferSource();
      recorded.buffer = buffer;
      recorded.connect(master);
      recorded.start(start);
    }
    for (const { track, osc, envelope } of voices) {
      osc.type = "triangle";
      osc.connect(envelope).connect(master);
      envelope.gain.setValueAtTime(0, ctx.currentTime);
      for (const step of track) {
        if (!step.pitch) continue;
        const t = start + step.startTime,
          stop = t + step.duration;
        osc.frequency.setValueAtTime(step.pitch.frequency, t);
        for (const point of step.contour?.slice(1) ?? []) {
          osc.frequency.exponentialRampToValueAtTime(
            step.pitch.frequency * 2 ** ((point.midi - step.pitch.midi) / 12),
            t + step.duration * point.at,
          );
        }
        envelope.gain.setValueAtTime(0, t);
        envelope.gain.linearRampToValueAtTime(
          (volume * 0.24) / headroom,
          t + Math.min(0.014, step.duration * 0.15),
        );
        const tail = stop - Math.min(0.032, step.duration * 0.32);
        if (plucked)
          envelope.gain.linearRampToValueAtTime(
            (volume * 0.018) / headroom,
            tail,
          );
        else envelope.gain.setValueAtTime((volume * 0.24) / headroom, tail);
        envelope.gain.linearRampToValueAtTime(
          0,
          stop - Math.min(0.009, step.duration * 0.09),
        );
      }
    }
    // Use a separate, short percussive tone so clicks can overlap guide notes.
    const click = beatSeconds ? ctx.createOscillator() : undefined;
    const clickGain = click ? ctx.createGain() : undefined;
    if (click && clickGain && beatSeconds) {
      click.connect(clickGain).connect(master);
      clickGain.gain.value = 0;
      for (let beat = 0; beat < Math.round(duration / beatSeconds); beat++) {
        const t = start + beat * beatSeconds;
        click.frequency.setValueAtTime(beat % 4 === 0 ? 1500 : 1050, t);
        clickGain.gain.setValueAtTime(0, t);
        clickGain.gain.linearRampToValueAtTime(volume * 0.18, t + 0.002);
        clickGain.gain.linearRampToValueAtTime(0, t + 0.029);
      }
      click.start(start);
      click.stop(start + duration);
    }
    const release = () => {
      if (ctx.state !== "closed") {
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
        for (const { osc } of voices) osc.stop(ctx.currentTime + 0.03);
        recorded?.stop(ctx.currentTime + 0.03);
        click?.stop(ctx.currentTime + 0.03);
      }
      this.gatedUntil = performance.now() + 330;
    };
    voices[0].osc.onended = () => {
      for (const { osc, envelope } of voices) {
        osc.disconnect();
        envelope.disconnect();
      }
      master.disconnect();
      recorded?.disconnect();
      click?.disconnect();
      clickGain?.disconnect();
      ended?.();
      if (this.releaseTone === release) this.releaseTone = undefined;
    };
    this.releaseTone = release;
    this.gatedUntil =
      livePitch || quietResponses ? startMs : startMs + duration * 1000 + 330;
    if (quietResponses)
      this.referenceWindows = steps
        .filter((s) => s.pitch)
        .map((s) => ({
          start: startMs + 1000 * s.startTime,
          end: startMs + 1000 * (s.startTime + s.duration) + 330,
        }));
    for (const { osc } of voices) {
      osc.start(start);
      osc.stop(start + duration);
    }
    return startMs;
  }
  async play(hz: number, volume: number, sustain = false) {
    this.stopReference();
    const id = ++this.playId;
    const ctx = this.playbackContext();
    await ctx.resume();
    if (id !== this.playId) return;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime;
    osc.type = "triangle";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(
      Math.max(0.0001, volume * 0.24),
      t + 0.025,
    );
    if (!sustain) gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.78);
    osc.connect(gain).connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      if (this.releaseTone === release) this.releaseTone = undefined;
    };
    const release = () => {
      const now = ctx.currentTime;
      if (ctx.state !== "closed") {
        const level = Math.max(0.0001, gain.gain.value);
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(level, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        osc.stop(now + 0.03);
      }
      this.gatedUntil = performance.now() + 330;
    };
    this.releaseTone = release;
    this.gatedUntil = sustain ? Infinity : performance.now() + 1100;
    osc.start(t);
    if (!sustain) osc.stop(t + 0.8);
  }
  dispose() {
    this.stop();
    if (this.output && this.output.state !== "closed")
      void this.output.close().catch(() => {});
    this.output = undefined;
  }
}
