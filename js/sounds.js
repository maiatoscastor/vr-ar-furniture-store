/**
 * Sound of the store, played with the A-Frame sound component.
 *
 * - quiet piano music in the whole store
 * - a wall clock in the dining room, louder as the customer gets closer
 * - water in the 360° video, heard from where the waterfall is
 * - footsteps while walking, and short signals that confirm an action
 */
import { DECOR } from './store-layout.js';

const scene = document.querySelector('a-scene');
const url = (file) => `url(assets/sound/${file})`;

const SIGNALS = {
  add: { file: 'coins.wav', volume: 0.5 },
  'voice-on': { file: 'voice-on.wav', volume: 0.5 },
  'voice-off': { file: 'voice-off.wav', volume: 0.5 },
  understood: { file: 'understood.wav', volume: 0.5 },
  'not-understood': { file: 'not-understood.wav', volume: 0.5 },
  step0: { file: 'step1.wav', volume: 0.22 },
  step1: { file: 'step2.wav', volume: 0.22 },
  step2: { file: 'step3.wav', volume: 0.22 },
  step3: { file: 'step4.wav', volume: 0.22 },
};

let holder = null;
let clock = null;
let water = null;
let on = true;
let quiet = false; // true while the microphone is listening
let walking = null;

/** Loads the sounds. Browsers only allow sound after a tap, so this is called by "Enter the store". */
export function startSounds(isOn) {
  on = isOn;
  holder = document.createElement('a-entity');
  Object.entries(SIGNALS).forEach(([name, { file, volume }]) => {
    holder.setAttribute(`sound__${name}`, { src: url(file), positional: false, volume, poolSize: 2 });
  });
  holder.setAttribute('sound__music', { src: url('music.m4a'), positional: false, volume: 0.45, loop: true, autoplay: true });
  scene.appendChild(holder);

  const { x, y, z } = DECOR.find(({ id }) => id === 'wall_clock');
  clock = document.createElement('a-entity');
  clock.setAttribute('position', { x, y, z });
  clock.setAttribute('sound', { src: url('clock.wav'), loop: true, autoplay: true, volume: 1.6, refDistance: 1, rolloffFactor: 2.2 });
  document.getElementById('store').appendChild(clock);

  // The listener exists as soon as the first sound does. This must happen during the tap.
  if (!scene.audioListener) scene.audioListener = new AFRAME.THREE.AudioListener();
  scene.audioListener.context.resume();
  applyVolume();
}

function applyVolume() {
  if (scene.audioListener) scene.audioListener.setMasterVolume(on ? (quiet ? 0.18 : 1) : 0);
}

export function setSound(isOn) {
  on = isOn;
  applyVolume();
  if (on && scene.audioListener) scene.audioListener.context.resume();
}

/**
 * What is heard depends on where the customer is.
 * @param {'store' | 'product' | 'video'} place the clock hangs in the store; in the video there is only water
 */
export function setPlace(place) {
  if (!holder) return;
  clock.setAttribute('sound', 'volume', place === 'store' ? 1.6 : 0);
  holder.setAttribute('sound__music', 'volume', place === 'video' ? 0 : 0.45);
}

/** Water, for as long as the video plays. It is loaded the first time. The position is the one of the waterfall. */
export function setWater(isPlaying) {
  if (!holder || (!water && !isPlaying)) return;
  if (!water) {
    water = document.createElement('a-entity');
    water.setAttribute('position', '0 1.6 -5');
    water.setAttribute('sound', { src: url('waterfall.wav'), loop: true, autoplay: true, volume: 0, refDistance: 5 });
    document.getElementById('forest').appendChild(water);
  }
  water.setAttribute('sound', 'volume', isPlaying ? 1.8 : 0);
}

/** Turns everything down while the customer speaks, so the microphone hears the voice and not the music. */
export function setQuiet(isQuiet) {
  quiet = isQuiet;
  applyVolume();
}

export function play(name) {
  if (!holder || !on) return;
  const sound = holder.components[`sound__${name}`];
  if (sound) sound.playSound();
}

/** Footsteps for as long as the customer is walking. */
export function setWalking(isWalking) {
  clearInterval(walking);
  if (!isWalking) return;
  let foot = 0;
  const step = () => { play(`step${foot % 4}`); foot += 1; };
  step();
  walking = setInterval(step, 520);
}

// Silence when the customer leaves the page, for example while the AR view is open.
document.addEventListener('visibilitychange', () => {
  if (!scene.audioListener || !holder) return;
  if (document.hidden) scene.audioListener.context.suspend();
  else scene.audioListener.context.resume();
});
