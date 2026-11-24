// This node observes the microphone only while an exercise owns it. Its output is silent.
class TakeCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { first, seconds } = options.processorOptions;
    this.first = first;
    this.end = first;
    this.ring = new Int16Array(Math.ceil(seconds * sampleRate));
    this.port.onmessage = ({ data }) => {
      if (data.type === "finish" && this.ring) {
        const from = Math.max(
          this.first,
          this.end - this.ring.length,
          data.from,
        );
        const until = Math.min(this.end, data.until);
        const samples = new Int16Array(Math.max(0, until - from));
        for (let i = 0; i < samples.length; i++)
          samples[i] = this.ring[(from + i - this.first) % this.ring.length];
        this.port.postMessage({ samples, from }, [samples.buffer]);
      }
      this.ring = null;
    };
  }
  process(inputs) {
    if (!this.ring) return false;
    const input = inputs[0][0];
    if (!input) return true;
    for (
      let i = Math.max(0, this.first - currentFrame);
      i < input.length;
      i++
    ) {
      this.ring[(currentFrame + i - this.first) % this.ring.length] =
        Math.round(32767 * Math.max(-1, Math.min(1, input[i])));
    }
    if (currentFrame + input.length > this.first)
      this.end = currentFrame + input.length;
    return true;
  }
}
registerProcessor("pitchroom-take", TakeCapture);
