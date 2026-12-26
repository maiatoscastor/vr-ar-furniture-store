/**
 * Voice control: microphone -> recogniser (js/voice-worker.js) -> text.
 *
 * Browsers have their own speech recognition, but Chrome on iPhone does not offer it and in
 * Safari on iOS 27 it only hears the first time (WebKit bug 321436). This one works in all of them,
 * and what the customer says never leaves the phone.
 */
import { PHRASES } from './commands.js';

const MODEL = new URL('../assets/voice/english-commands.tar.gz', import.meta.url).href;

/**
 * States: 'off', 'loading', 'listening', 'blocked' (no permission), 'no-microphone', 'failed'.
 * Events: 'state' ({ state }), 'progress' ({ progress }), 'partial' ({ text }), 'heard' ({ text }).
 */
export class Voice extends EventTarget {
  state = 'off';

  #stream = null;
  #audio = null;
  #worker = null;
  #ready = null; // resolves when the recogniser has loaded
  #turn = 0; // increases with every start and stop, so a late answer from an old start is ignored

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  #setState(state) {
    this.state = state;
    this.#emit('state', { state });
  }

  /** Must be called from a tap: the browser asks for permission to use the microphone. */
  async start() {
    if (this.state === 'loading' || this.state === 'listening') return;
    this.#turn += 1;
    const turn = this.#turn;
    this.#setState('loading');
    try {
      if (!navigator.mediaDevices || !window.AudioWorkletNode) throw new DOMException('', 'NotFoundError');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (turn !== this.#turn) { stream.getTracks().forEach((track) => track.stop()); return; }
      this.#stream = stream;
      stream.getAudioTracks()[0].addEventListener('ended', () => this.stop()); // unplugged, or stopped by the phone

      this.#audio = new (window.AudioContext || window.webkitAudioContext)();
      await this.#audio.audioWorklet.addModule(new URL('voice-capture.js', import.meta.url).href);
      await this.#loadRecogniser(this.#audio.sampleRate);
      if (turn !== this.#turn) return;

      const microphone = this.#audio.createMediaStreamSource(stream);
      const capture = new AudioWorkletNode(this.#audio, 'voice-capture');
      const silent = this.#audio.createGain(); // the customer should not hear their own voice
      silent.gain.value = 0;
      capture.port.onmessage = ({ data }) => { if (turn === this.#turn) this.#worker.postMessage(data, [data.buffer]); };
      microphone.connect(capture).connect(silent).connect(this.#audio.destination);
      await this.#audio.resume();
      if (turn === this.#turn) this.#setState('listening');
    } catch (error) {
      if (turn !== this.#turn) return;
      this.#release();
      const problem = { NotAllowedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'no-microphone' };
      if (!problem[error && error.name]) console.error('Voice control could not start', error);
      this.#setState(problem[error && error.name] || 'failed');
    }
  }

  stop() {
    this.#turn += 1;
    this.#release();
    if (this.state !== 'off') this.#setState('off');
  }

  /** Switches the microphone off. The recogniser stays ready, so the next start is quick. */
  #release() {
    if (this.#stream) this.#stream.getTracks().forEach((track) => track.stop());
    if (this.#audio) this.#audio.close();
    this.#stream = null;
    this.#audio = null;
    if (this.#worker) this.#worker.postMessage({ reset: true });
  }

  #loadRecogniser(sampleRate) {
    if (this.#worker && this.sampleRate === sampleRate) return this.#ready; // loaded, or still loading after a cancel
    if (this.#worker) this.#worker.terminate();
    this.sampleRate = sampleRate;
    const worker = new Worker(new URL('voice-worker.js', import.meta.url));
    this.#worker = worker;
    this.#ready = new Promise((resolve, reject) => {
      const fail = (reason) => { worker.terminate(); if (this.#worker === worker) this.#worker = null; reject(new Error(reason)); };
      worker.onerror = (event) => fail(event.message || 'The recogniser could not be loaded');
      worker.onmessage = ({ data }) => {
        if (data.ready) resolve();
        else if (data.error) fail(data.error);
        else if (data.progress !== undefined) {
          if (this.state === 'loading') this.#emit('progress', { progress: data.progress });
        } else if (this.state !== 'listening') { /* sound that was still on its way when the microphone was switched off */ }
        else if (data.text) this.#emit('heard', { text: data.text });
        else if (data.partial) this.#emit('partial', { text: data.partial });
      };
      worker.postMessage({ load: { model: MODEL, phrases: PHRASES, sampleRate } });
    });
    return this.#ready;
  }
}
