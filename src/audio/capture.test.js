import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { it, expect } from "vitest";
const script = readFileSync(
  new URL("../../public/take-capture.js", import.meta.url),
  "utf8",
);
function processor(first, seconds) {
  let capture;
  let result;
  const env = {
    sampleRate: 10,
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = {
        postMessage: (data) => {
          result = data;
        },
      };
    },
    registerProcessor: (_name, ctor) => {
      capture = new ctor({ processorOptions: { first, seconds } });
    },
  };
  runInNewContext(script, env);
  return {
    feed(frame, samples) {
      env.currentFrame = frame;
      return capture.process([[Float32Array.from(samples)]]);
    },
    finish(from, until) {
      capture.port.onmessage({ data: { type: "finish", from, until } });
      return result;
    },
    cancel() {
      capture.port.onmessage({ data: { type: "discard" } });
    },
  };
}
it("starts at the scored frame and excludes count-in and trailing samples", () => {
  const c = processor(3, 2);
  c.feed(0, [1, 1, 1, 0.5, -0.5, 1, -1, 0, 1]);
  const r = c.finish(3, 8);
  expect(r.from).toBe(3);
  expect([...r.samples]).toEqual([16384, -16383, 32767, -32767, 0]);
});
it("trims a hold to its last continuous segment, including across ring wrap", () => {
  const c = processor(0, 0.5);
  c.feed(0, [1, 1, 1, 1, 1, 0.25, 0.5, 0.75, 1, 0]);
  expect([...c.finish(6, 9).samples]).toEqual([16384, 24575, 32767]);
});
it("bounds a long attempt and discards cancelled audio", () => {
  const c = processor(0, 0.3);
  c.feed(0, [1, 1, 1, 0, 0.5, 0]);
  expect(c.finish(0, 9).from).toBe(3);
  const discarded = processor(0, 1);
  discarded.feed(0, [0.5]);
  discarded.cancel();
  expect(discarded.feed(1, [1])).toBe(false);
  expect(discarded.finish(0, 2)).toBeUndefined();
});
