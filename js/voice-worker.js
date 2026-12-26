/**
 * Speech recognition in the background, so the 3D store stays smooth.
 *
 * The speech stays on the phone: the recogniser and its English model run here,
 * in WebAssembly. Nothing that is said is sent to a server.
 *
 * Messages in:  { load: { model, phrases, sampleRate } }, then Float32Array pieces of sound
 * Messages out: { progress }, { ready }, { partial }, { text }, { error }
 */
/* global LoadVosk */
importScripts('../lib/vosk/vosk.js');

const CACHE = 'voice-model-1'; // change the number when the model file changes
let recognizer = null;
let vosk = null;
let memory = { address: 0, size: 0 };

/** Downloads the model once. Later visits read it from the browser cache. */
async function fetchModel(url) {
  const cache = await caches.open(CACHE).catch(() => null); // not available in some private windows
  const saved = cache && await cache.match(url);
  if (saved) return new Uint8Array(await saved.arrayBuffer());

  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('Content-Length')) || 0;
  const pieces = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    received += value.length;
    if (total) postMessage({ progress: Math.min(received / total, 1) });
  }
  const model = new Uint8Array(received);
  pieces.reduce((offset, piece) => { model.set(piece, offset); return offset + piece.length; }, 0);
  if (cache) cache.put(url, new Response(model.slice())).catch(() => {}); // storage full: download again next time
  return model;
}

async function loadEngine() {
  const response = await fetch('../lib/vosk/vosk.wasm');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return LoadVosk({ wasmBinary: await response.arrayBuffer() });
}

async function load({ model, phrases, sampleRate }) {
  const [engine, archive] = await Promise.all([loadEngine(), fetchModel(model)]);
  vosk = engine;
  vosk.SetLogLevel(-1);
  vosk.FS.writeFile('/model.tar.gz', archive);
  await new Promise((resolve, reject) => {
    vosk.ArchiveHelper.implement({ onsuccess: resolve, onerror: reject }).Extract('/model.tar.gz', '/model', true);
  });
  vosk.FS.unlink('/model.tar.gz');
  // Only the phrases of the store are recognised. "[unk]" catches everything else.
  recognizer = new vosk.Recognizer(new vosk.Model('/model'), sampleRate, JSON.stringify([...phrases, '[unk]']));
  postMessage({ ready: true });
}

/** @param {Float32Array} sound samples between -1 and 1 */
function listen(sound) {
  const size = sound.length * 4;
  if (memory.size !== size) {
    if (memory.address) vosk._free(memory.address);
    memory = { address: vosk._malloc(size), size };
  }
  // The recogniser expects the range of 16-bit sound.
  vosk.HEAPF32.set(sound.map((value) => value * 32768), memory.address / 4);
  if (recognizer.AcceptWaveform(memory.address, sound.length)) {
    postMessage({ text: JSON.parse(recognizer.Result()).text });
  } else {
    postMessage({ partial: JSON.parse(recognizer.PartialResult()).partial });
  }
}

self.onmessage = ({ data }) => {
  if (data.load) load(data.load).catch((error) => postMessage({ error: String((error && error.message) || error) }));
  else if (data.reset) { if (recognizer) recognizer.FinalResult(); } else if (recognizer) listen(data);
};
