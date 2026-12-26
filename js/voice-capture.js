/** Runs next to the microphone: joins the tiny pieces of sound and sends them to the page. */
registerProcessor('voice-capture', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sound = new Float32Array(4096);
    this.length = 0;
  }

  process([input]) {
    const channel = input[0];
    if (!channel) return true;
    this.sound.set(channel, this.length);
    this.length += channel.length;
    if (this.length === this.sound.length) {
      this.port.postMessage(this.sound, [this.sound.buffer]);
      this.sound = new Float32Array(4096);
      this.length = 0;
    }
    return true;
  }
});
