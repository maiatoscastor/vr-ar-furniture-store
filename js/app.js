/**
 * Connects the 3D store with the buttons and panels on the page.
 *
 * The page has four modes (data-mode on <body>):
 *   intro   start screen over the entrance of the store
 *   store   walking along the route
 *   product one product in a 360° room, ready to open in AR
 *   video   standing inside the 360° video
 */
import './components.js';
import { makeEnvironment } from './components.js';
import { PRODUCTS, ROOMS, modelUrl, formatPrice, formatSize } from './catalog.js';
import { STOPS, PATH, WALLS, BOUNDS, SCREEN } from './store-layout.js';
import { buildStore } from './store.js';
import { arMode, openInAr, onArMissing } from './ar.js';
import { Voice } from './voice.js';
import { HELP, understand, suggestions } from './commands.js';
import { startSounds, setSound, setQuiet, setPlace, setWater, setWalking, play } from './sounds.js';
import { cartLines, cartCount, cartTotal, changeQuantity, emptyCart, onCartChange } from './cart.js';

const { THREE } = AFRAME;
const $ = (id) => document.getElementById(id);
const scene = document.querySelector('a-scene');
const film = $('waterfall'); // the <video> of the 360° video

let stopIndex = 0;
let currentProduct = null;
let currentRoom = 'loft';
let storeEnvironment = null;
let motionSensors = false; // true when the phone itself controls where the customer looks
const voice = new Voice();

/** Choices of the customer that are kept for the next visit. */
const SETTINGS = 'furniture-store-settings';
const settings = { sound: true, moveBy: null, arSeen: false }; // moveBy: 'walk', 'jump', or null when not chosen yet
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS))); } catch { /* first visit or private window */ }
function saveSettings(changes) {
  Object.assign(settings, changes);
  try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* keep them for this visit only */ }
}

/* ---------- Helpers ---------- */

/** Creates an HTML element. Children can be elements or text. */
function html(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(attributes).forEach(([key, value]) => {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value);
  });
  el.append(...children);
  return el;
}

let toastTimer;
/**
 * Short message above the panel.
 * @param {{ label: string, run: () => void }} [action] button in the message, for example "Undo"
 */
function toast(message, action) {
  $('toast-text').textContent = message;
  $('toast-action').hidden = !action;
  if (action) {
    $('toast-action').textContent = action.label;
    $('toast-action').onclick = () => { $('toast').hidden = true; action.run(); };
  }
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 7000 : 4500);
}

/** Opens a sheet. Only one is open at a time, and the voice bar moves into it so it stays visible. */
function openSheet(id) {
  const sheet = $(id);
  if (sheet.open) return;
  closeSheets();
  sheet.showModal();
  sheet.append($('voice-bar'));
}

const openedSheet = () => document.querySelector('dialog[open]');
const closeSheets = () => document.querySelectorAll('dialog[open]').forEach((sheet) => sheet.close());

function addToCart(id) {
  changeQuantity(id, 1);
  play('add');
  toast(`${PRODUCTS[id].name} added to cart`, { label: 'Undo', run: () => changeQuantity(id, -1) });
}

/* ---------- Store, product or video ---------- */

const place = () => document.body.dataset.mode;

/** Shows one of the three places and hides the other two. */
function showPlace(name) {
  document.body.dataset.mode = name;
  $('store').object3D.visible = name === 'store';
  $('room').object3D.visible = name === 'product';
  $('forest').object3D.visible = name === 'video';
  if (name !== 'product') currentProduct = null;
  if (name !== 'video') film.pause();
  hint('');
  setWalking(false);
  setPlace(name);
}

/** Puts the customer in the middle of a room or video, facing the front wherever the phone points. */
function standInTheMiddle() {
  const cameraYaw = new THREE.Euler().setFromQuaternion($('camera').object3D.quaternion, 'YXZ').y;
  walker().stop();
  $('rig').object3D.position.set(0, 0, 0);
  $('rig').object3D.rotation.y = -cameraYaw;
}

/** Leaves the product or the video. The customer is again where they were in the store. */
function backToStore() {
  showPlace('store');
  scene.object3D.environment = storeEnvironment;
  scene.object3D.environmentIntensity = 1;
  walker().goTo(STOPS[stopIndex], true);
  showStop();
  fitCamera();
}

/* ---------- Walking through the store ---------- */

const walker = () => $('rig').components['path-walker'];

function showStop() {
  const stop = STOPS[stopIndex];
  $('zone').textContent = stop.zone;
  $('stop-count').textContent = `Stop ${stopIndex + 1} of ${STOPS.length}`;
  $('stop-progress').replaceChildren(...STOPS.map((_, index) => html('span', { class: index <= stopIndex ? 'done' : '' })));
  $('stop-products').replaceChildren(...stop.products.map((id) => html('button', { class: 'product-row', onclick: () => openProduct(id) },
    html('span', { class: 'product-row-name' }, PRODUCTS[id].name, html('span', { class: 'muted' }, 'See it at home with AR')),
    html('span', { class: 'price' }, formatPrice(PRODUCTS[id].price)),
    html('span', { class: 'view' }, 'View in 3D'))));
  if (stop.video) {
    $('stop-products').append(html('button', { class: 'product-row', onclick: openVideo },
      html('span', { class: 'product-row-name' }, 'Forest waterfall', html('span', { class: 'muted' }, '360° video with sound')),
      html('span', { class: 'view' }, 'Step inside')));
  }
  if (stop.checkout) $('stop-products').append(html('p', { class: 'muted' }, cartCount() ? `Your cart: ${cartSummary()}` : 'Your cart is empty.'));

  $('previous').disabled = stopIndex === 0;
  $('next').textContent = stop.checkout ? 'Open cart' : `Next: ${STOPS[stopIndex + 1].name}`;
}

async function goToStop(index) {
  if (place() !== 'store') backToStore();
  const from = stopIndex;
  stopIndex = index;
  showStop();
  drawMap();
  if (from === index) { walker().face(STOPS[index].look); return; }

  $('zone').textContent = `Walking to ${STOPS[index].name}…`;
  setWalking(movement() === 'walk');
  explainJump();
  const walk = walker().goTo(STOPS[index]);
  fitCamera(); // the furniture of each stop has a different height
  const arrived = await walk;
  if (!arrived) return; // another walk replaced this one
  setWalking(false);
  $('zone').textContent = STOPS[index].zone;
}

/** Taps on furniture: walk there first if it is far away, otherwise open it. */
function onTap(target) {
  const { product, checkout, video } = target.dataset;
  if (video) {
    if (STOPS[stopIndex].video) openVideo();
    else goToStop(STOPS.findIndex((stop) => stop.video));
  } else if (checkout) {
    if (STOPS[stopIndex].checkout) openCart();
    else goToStop(STOPS.findIndex((stop) => stop.checkout));
  } else if (product) {
    if (STOPS[stopIndex].products.includes(product)) openProduct(product);
    else goToStop(STOPS.findIndex((stop) => stop.products.includes(product)));
  }
}

/* ---------- Product in a 360° room ---------- */

function openProduct(id) {
  showPlace('product');
  currentProduct = id;
  const product = PRODUCTS[id];
  const [w, d] = product.size.map((cm) => cm / 100);
  $('product-name').textContent = product.name;
  $('product-price').textContent = formatPrice(product.price);
  $('product-size').textContent = formatSize(product.size);
  showArNote(AR_NOTE);
  hint('Drag the furniture to turn it');

  $('room-model').setAttribute('rotation', { x: 0, y: product.yaw, z: 0 });
  $('room-model').setAttribute('store-model', { src: modelUrl(id) });

  const holder = $('room-product');
  holder.object3D.rotation.y = -0.45;
  holder.setAttribute('contact-shadow', { width: w, depth: d, opacity: 0.6 });
  if (sizeShown) showSize(true); // measurements of this product instead of the last one

  standInTheMiddle();
  showRoom(currentRoom);
  fitCamera();
}

/** Instruction or status in front of the 3D view. It stays until it is done. */
function hint(text) {
  $('hint').textContent = text;
  $('hint').hidden = !text;
}

let sizeShown = false;
function showSize(show) {
  sizeShown = show;
  $('toggle-size').textContent = show ? 'Hide size' : 'Show size';
  $('toggle-size').setAttribute('aria-pressed', show);
  if (show) {
    const [width, depth, height] = PRODUCTS[currentProduct].size.map((cm) => cm / 100);
    $('room-product').setAttribute('size-lines', { width, depth, height });
  } else $('room-product').removeAttribute('size-lines');
  fitCamera();
}

/** Turns the furniture a quarter, as asked by voice. */
function turnProduct(direction) {
  const { rotation } = $('room-product').object3D;
  const from = rotation.y;
  const angle = (direction === 'left' ? -1 : 1) * (Math.PI / 4);
  const begin = performance.now();
  const step = (now) => {
    const t = Math.min((now - begin) / 500, 1);
    rotation.y = from + angle * t * (2 - t);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  hint('');
}

function showRoom(key) {
  if (key !== currentRoom || !$('room-photo').getObject3D('photo')) hint(`Loading ${ROOMS[key].name.toLowerCase()}…`);
  currentRoom = key;
  $('rooms').querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', button.dataset.room === key));
  const { photo, photoYaw } = ROOMS[key];
  $('room-photo').setAttribute('room-photo', { src: photo, yaw: photoYaw });
}

$('room-photo').addEventListener('room-photo-loaded', ({ detail }) => {
  if (place() !== 'product') return;
  hint(productTurned ? '' : 'Drag the furniture to turn it');
  scene.object3D.environment = detail.environment;
  scene.object3D.environmentIntensity = 1.7;
  scene.object3D.environmentRotation.y = THREE.MathUtils.degToRad(detail.yaw + 180);
});
$('room-photo').addEventListener('room-photo-error', () => {
  hint('');
  toast('This room could not be loaded. Check your connection.', { label: 'Try again', run: () => {
    const key = currentRoom;
    $('room-photo').setAttribute('room-photo', { src: '' });
    showRoom(key);
  } });
});

/* ---------- 360° video ---------- */

const LOOK_AROUND = 'Look all around you';
let lookedFrom = null; // where the customer looked when the video started, until they look around

const cameraDirection = () => scene.camera.getWorldDirection(new THREE.Vector3());

function openVideo() {
  showPlace('video');
  // A photo of the same place, so there is something to see while the video loads.
  $('forest-photo').setAttribute('src', 'assets/video/waterfall-360.jpg');
  standInTheMiddle();
  fitCamera();
  lookedFrom = null;
  playVideo();
}

const showPlayButton = () => { $('play-video').textContent = film.paused ? 'Play' : 'Pause'; };

async function playVideo() {
  if (film.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) hint('Loading the video…');
  try {
    await film.play();
  } catch (error) {
    // The browser wants a tap first, for example after a voice command on a phone that saves battery.
    if (error.name === 'NotAllowedError') hint('Tap Play to start the video');
  }
  showPlayButton();
}

film.addEventListener('playing', () => {
  if (place() !== 'video') { film.pause(); return; } // the customer left while it was loading
  $('forest-video').object3D.visible = true;
  if (!lookedFrom) {
    lookedFrom = cameraDirection();
    hint(LOOK_AROUND);
  } else if ($('hint').textContent !== LOOK_AROUND) hint('');
});
// The button and the sound follow the video, also when the browser itself stops it.
['play', 'playing', 'pause'].forEach((name) => film.addEventListener(name, () => {
  showPlayButton();
  setWater(name === 'playing');
}));
film.addEventListener('error', () => {
  if (place() !== 'video') return;
  hint('');
  toast('The video could not be loaded. Check your connection.', { label: 'Try again', run: () => { film.load(); playVideo(); } });
});

/** The tip disappears once the customer has looked around. */
function checkLookedAround() {
  if ($('hint').textContent === LOOK_AROUND && cameraDirection().angleTo(lookedFrom) > THREE.MathUtils.degToRad(40)) hint('');
}

/* ---------- Touch and mouse on the 3D scene ---------- */

let productTurned = false; // the tip is not needed again once the customer has done it
const pointer = { down: false, turning: false, moved: false, x: 0, y: 0 };
const raycaster = new THREE.Raycaster();

/** Points the raycaster from the camera through a position on the screen. */
function aim(event) {
  const box = scene.canvas.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(
    ((event.clientX - box.left) / box.width) * 2 - 1,
    -((event.clientY - box.top) / box.height) * 2 + 1,
  ), scene.camera);
}

/** The furniture, price tag or counter under the finger. Walls block what is behind them. */
function pick(event) {
  aim(event);
  const objects = [...document.querySelectorAll('#store .tappable')].map((el) => el.object3D);
  const [hit] = raycaster.intersectObjects(objects, true);
  let object = hit && hit.object;
  while (object && !object.el) object = object.parent;
  const { product, checkout, video } = object ? object.el.dataset : {};
  return product || checkout || video ? object.el : null;
}

/**
 * Store: a tap picks furniture, a drag looks around.
 * Product: dragging the furniture turns it, dragging anywhere else looks around.
 * Video: a drag looks around.
 */
function setUpPointer(canvas) {
  // Capture phase: this has to run before the look-controls of A-Frame.
  canvas.addEventListener('pointerdown', (event) => {
    Object.assign(pointer, { down: true, moved: false, turning: false, x: event.clientX, y: event.clientY });
    if (place() !== 'product') return;
    aim(event);
    // Test against the bounding box: thin legs would be hard to grab with a finger.
    pointer.turning = raycaster.ray.intersectsBox(new THREE.Box3().setFromObject($('room-model').object3D));
    $('camera').setAttribute('look-controls', { touchEnabled: !pointer.turning, mouseEnabled: !pointer.turning });
  }, true);

  window.addEventListener('pointermove', (event) => {
    if (!pointer.down) {
      if (event.pointerType === 'mouse' && event.target === canvas) canvas.style.cursor = place() === 'store' && pick(event) ? 'pointer' : '';
      return;
    }
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) pointer.moved = true;
    if (!pointer.turning) return;
    $('room-product').object3D.rotation.y += (event.clientX - pointer.x) * 0.011;
    pointer.x = event.clientX;
    if (pointer.moved) { productTurned = true; hint(''); }
  });

  const release = (event) => {
    if (!pointer.down) return;
    pointer.down = false;
    if (pointer.turning) {
      pointer.turning = false;
      $('camera').setAttribute('look-controls', { touchEnabled: true, mouseEnabled: true });
    } else if (event.type === 'pointerup' && !pointer.moved && place() === 'store') {
      const target = pick(event);
      if (target) onTap(target);
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}

/* ---------- AR ---------- */

const AR_NOTE = 'Opens the camera to place it on your floor.';
const showArNote = (message) => { $('ar-note').textContent = message; };

/** @param {boolean} byVoice browsers only open the camera after a tap, so voice stops one step before */
function viewInAr(byVoice = false) {
  const id = currentProduct;
  const mode = arMode();
  if (mode === 'none') openOnPhone(id);
  else if (mode === 'other-browser') showArNote('This browser cannot open the camera view. Open this page in Safari on iPhone, or in Chrome on Android.');
  else if (byVoice || !settings.arSeen) openSheet('ar-dialog'); // what to do, before the camera opens
  else openCamera(id);
}

function openCamera(id) {
  saveSettings({ arSeen: true });
  closeSheets();
  voice.stop(); // the microphone is not needed while the camera is open
  toast('Opening the camera…');
  openInAr(id, () => addToCart(id));
}

/** Computers have no AR: a QR code opens the same product on the phone. */
async function openOnPhone(id) {
  const address = new URL(window.location.pathname, window.location.origin);
  address.searchParams.set('product', id);
  $('phone-link').href = address.href;
  $('phone-link').textContent = address.host + address.pathname;
  openSheet('phone-dialog');
  try {
    const { default: qrcode } = await import('../lib/qrcode.mjs');
    const code = qrcode(0, 'M'); // 0: the smallest code that fits the address
    code.addData(address.href);
    code.make();
    $('phone-code').src = code.createDataURL(8, 16);
    $('phone-code').hidden = false;
  } catch {
    $('phone-code').hidden = true; // the address below still works
  }
}

/* ---------- Store map ---------- */

function drawMap() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = (tag, attributes, text) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attributes).forEach(([key, value]) => el.setAttribute(key, value));
    if (text) el.textContent = text;
    return el;
  };
  const { x0, x1, z0, z1 } = BOUNDS;
  // The entrance is at the bottom of the map, as the customer sees the store.
  const map = svg('svg', { viewBox: `${x0 - 0.3} ${z0 - 0.3} ${x1 - x0 + 0.6} ${z1 - z0 + 0.6}`, class: 'map' });
  WALLS.forEach(({ x, z, w, d }) => map.append(svg('rect', { x: x - w / 2, y: z - d / 2, width: w, height: d, class: 'map-wall' })));
  [['Living room', -3, 4.9], ['Dining room', 3.2, -0.6], ['Office', -2, -6.1], ['Checkout', 4.1, -6.1]]
    .forEach(([text, x, y]) => map.append(svg('text', { x, y, class: 'map-zone' }, text)));
  map.append(svg('polyline', { points: PATH.map((p) => p.join(',')).join(' '), class: 'map-path' }));
  STOPS.forEach((stop, index) => {
    const here = index === stopIndex;
    const dot = svg('g', { class: `map-stop${here ? ' here' : ''}`, role: 'button', tabindex: 0, 'aria-label': `${stop.name}${here ? ', you are here' : ''}` });
    dot.append(svg('circle', { cx: stop.at[0], cy: stop.at[1], r: 0.85, class: 'map-hit' }));
    dot.append(svg('circle', { cx: stop.at[0], cy: stop.at[1], r: here ? 0.42 : 0.26 }));
    const go = () => { closeSheets(); goToStop(index); };
    dot.addEventListener('click', go);
    dot.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); } });
    map.append(dot);
  });
  $('map').replaceChildren(map, html('p', { class: 'muted' }, `You are at: ${STOPS[stopIndex].name}. Tap a dot to walk there.`));
}

/* ---------- Cart ---------- */

const cartSummary = () => `${cartCount()} ${cartCount() === 1 ? 'item' : 'items'}, ${formatPrice(cartTotal())}`;

function openCart() {
  removed = null;
  drawCart();
  openSheet('cart-dialog');
}

let removed = null; // last product taken out of the cart, so it can be put back
function takeOne(id) {
  removed = cartLines().find((line) => line.id === id).quantity === 1 ? id : null;
  changeQuantity(id, -1);
}

function drawCart() {
  const count = cartCount();
  $('cart-count').textContent = count;
  $('cart-count').hidden = count === 0;
  $('open-cart').setAttribute('aria-label', count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart, empty');
  $('cart-title').textContent = 'Your cart';
  if (STOPS[stopIndex].checkout) showStop();

  const undo = removed ? [html('p', { class: 'removed' }, `${PRODUCTS[removed].name} removed`,
    html('button', { class: 'link', onclick: () => { const id = removed; removed = null; changeQuantity(id, 1); } }, 'Undo'))] : [];
  if (!count) {
    $('cart-content').replaceChildren(...undo, html('p', { class: 'muted' }, 'Your cart is empty. Open a product in the store and add it here.'));
    return;
  }
  const lines = cartLines().map(({ id, quantity, product }) => html('li', {},
    html('div', { class: 'line-name' }, product.name, html('span', { class: 'muted' }, formatPrice(product.price * quantity))),
    html('div', { class: 'stepper' },
      html('button', { 'aria-label': `Remove one ${product.name}`, onclick: () => takeOne(id) }, '−'),
      html('span', {}, String(quantity)),
      html('button', { 'aria-label': `Add one ${product.name}`, onclick: () => { removed = null; changeQuantity(id, 1); } }, '+'))));
  $('cart-content').replaceChildren(
    ...undo,
    html('ul', { class: 'lines' }, ...lines),
    html('p', { class: 'total' }, 'Total', html('span', {}, formatPrice(cartTotal()))),
    html('button', { class: 'button primary wide', onclick: pay }, `Pay ${formatPrice(cartTotal())}`),
    html('p', { class: 'note' }, 'This is a demo. No real payment is made.'),
  );
}

/** Simulated payment: there is no card form and nothing is sent anywhere. */
function pay() {
  const total = formatPrice(cartTotal());
  emptyCart();
  $('cart-title').textContent = 'Order placed';
  $('cart-content').replaceChildren(
    html('p', {}, `Your demo order of ${total} is complete. Nothing was charged.`),
    html('button', { class: 'button primary wide', onclick: () => { closeSheets(); goToStop(0); } }, 'Back to the entrance'),
  );
}

/* ---------- Finding the furniture again ---------- */

/** The point the customer came to see: the product, or the furniture of this stop. */
const target = () => (currentProduct ? [0, $('room-product').object3D.position.z] : STOPS[stopIndex].look);

/** When the customer has looked away, a button on the side of the furniture brings it back. */
function checkView() {
  if (place() === 'video') { // here the customer is meant to look away
    $('find').hidden = true;
    checkLookedAround();
    return;
  }
  const rig = $('rig').object3D;
  const [x, z] = target();
  const direction = new THREE.Vector3();
  scene.camera.getWorldDirection(direction);
  const looking = Math.atan2(direction.x, direction.z);
  const furniture = Math.atan2(x - rig.position.x, z - rig.position.z);
  const angle = Math.atan2(Math.sin(furniture - looking), Math.cos(furniture - looking)); // positive: to the left
  const { move, turning } = walker();
  const lost = !move && !turning && Math.abs(angle) > THREE.MathUtils.degToRad(48);
  $('find').hidden = !lost;
  if (!lost) return;
  const name = currentProduct ? PRODUCTS[currentProduct].name : STOPS[stopIndex].name;
  $('find').textContent = angle > 0 ? `← ${name}` : `${name} →`;
  $('find').classList.toggle('left', angle > 0);
}

/* ---------- Sound, movement and help ---------- */

function switchSound(on) {
  saveSettings({ sound: on });
  setSound(on);
  $('sound').setAttribute('aria-pressed', on);
}

/** Phones have a setting for people who feel sick when the screen moves. It decides until the customer chooses. */
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const movement = () => settings.moveBy || (reducedMotion.matches ? 'jump' : 'walk');

function applyMovement() {
  walker().jump = movement() === 'jump';
  document.querySelectorAll('[data-movement]').forEach((button) => button.setAttribute('aria-pressed', button.dataset.movement === movement()));
}
reducedMotion.addEventListener('change', applyMovement);

function chooseMovement(moveBy) {
  saveSettings({ moveBy });
  applyMovement();
}

let jumpExplained = false;
/** Says once why the store jumps when the customer did not ask for it, and offers to walk. */
function explainJump() {
  if (jumpExplained || settings.moveBy || !reducedMotion.matches) return;
  jumpExplained = true;
  toast('This device reduces motion, so you jump between stops.', { label: 'Walk', run: () => {
    chooseMovement('walk');
    toast('Now you walk between stops');
  } });
}

/* ---------- Voice ---------- */

let voiceTimer;
/** What the voice bar says. `choices` are products to pick from when it is not clear which one was meant. */
function voiceBar(title, detail = '', { choices = [], progress = null } = {}) {
  clearTimeout(voiceTimer);
  $('voice-title').textContent = title;
  $('voice-detail').textContent = detail;
  $('voice-progress').hidden = progress === null;
  if (progress !== null) $('voice-progress').value = progress;
  $('voice-choices').hidden = !choices.length;
  $('voice-choices').replaceChildren(...choices.map((id) => html('button', { onclick: () => run({ action: 'open', value: id }) }, PRODUCTS[id].name)));
  $('voice-bar').hidden = false;
}

function showListening() {
  const examples = suggestions(place(), STOPS[stopIndex]);
  voiceBar('Listening', `Say ${examples.map((phrase) => `“${phrase}”`).join(' or ')}`);
}

/** Shows a result long enough to read it, then goes back to the examples. */
function answer(title, detail, options) {
  voiceBar(title, detail, options);
  voiceTimer = setTimeout(() => { if (voice.state === 'listening') showListening(); }, options ? 9000 : 3200);
}

voice.addEventListener('state', ({ detail: { state } }) => {
  $('voice').setAttribute('aria-pressed', state === 'listening');
  $('voice').classList.toggle('busy', state === 'loading');
  $('voice-bar').classList.toggle('live', state === 'listening');
  setQuiet(state === 'listening');
  const problems = {
    blocked: ['The microphone is blocked', 'Reload the page, tap Voice and choose Allow. If it does not ask, look in the browser settings.'],
    'no-microphone': ['No microphone found', 'Connect one, then tap Voice again.'],
    failed: ['Voice could not start', 'Check your connection, then tap Voice again.'],
  };
  if (state === 'loading') voiceBar('Starting voice…', 'Allow the microphone if your browser asks.');
  else if (state === 'listening') { play('voice-on'); showListening(); } else if (problems[state]) {
    play('not-understood');
    voiceBar(...problems[state]);
    voiceTimer = setTimeout(() => { $('voice-bar').hidden = true; }, 9000);
  } else {
    clearTimeout(voiceTimer);
    $('voice-bar').hidden = true;
    play('voice-off');
  }
});
voice.addEventListener('progress', ({ detail: { progress } }) => {
  voiceBar(`Downloading voice… ${Math.round(progress * 100)}%`, 'Only the first time, 28 MB.', { progress });
});
voice.addEventListener('partial', ({ detail: { text } }) => {
  if (!text.includes('[unk]')) voiceBar('Listening', `“${text}”`);
});
voice.addEventListener('heard', ({ detail: { text } }) => {
  const command = understand(text);
  const said = `“${text.replaceAll('[unk]', '…')}”`;
  if (!command) {
    play('not-understood');
    answer('I did not get that', 'Say “help” to see all the commands.');
  } else if (command.choices) {
    play('not-understood');
    answer('Which one?', '', { choices: command.choices });
  } else {
    const { done, problem } = run(command);
    play(problem ? 'not-understood' : 'understood');
    if (voice.state === 'listening') answer(said, problem || done);
  }
});

/**
 * Does what a command says.
 * @returns {{ done: string } | { problem: string }} what happened, or why it is not possible now
 */
function run({ action, value }) {
  const needsProduct = ['add-to-cart', 'ar', 'size', 'turn', 'room'].includes(action);
  if (needsProduct && !currentProduct) return { problem: 'Open a piece of furniture first.' };
  if (['pause', 'play'].includes(action) && place() !== 'video') return { problem: 'Say “watch the video” first.' };
  const sheet = openedSheet();
  if (!['close', 'back', 'sound-on', 'sound-off', 'stop-listening'].includes(action)) closeSheets();
  const walkTo = (index) => {
    goToStop(index);
    return { done: `${movement() === 'walk' ? 'Walking to' : 'Now at'} ${STOPS[index].name}` };
  };

  switch (action) {
    case 'next':
      if (!STOPS[stopIndex].checkout) return walkTo(stopIndex + 1);
      openCart();
      return { done: 'Your cart is open' };
    case 'back':
    case 'close':
      if (sheet) sheet.close();
      else if (place() !== 'store') backToStore();
      else if (action === 'close') return { problem: 'There is nothing to close.' };
      else if (stopIndex === 0) return { problem: 'This is the first stop.' };
      else return walkTo(stopIndex - 1);
      return { done: sheet ? 'Closed' : 'Back in the store' };
    case 'back-to-store':
      if (place() !== 'store') backToStore();
      return { done: 'Back in the store' };
    case 'open':
      stopIndex = STOPS.findIndex((stop) => stop.products.includes(value));
      showStop();
      drawMap();
      openProduct(value);
      return { done: `${PRODUCTS[value].name} is open` };
    case 'video':
      if (place() !== 'video') {
        stopIndex = STOPS.findIndex((stop) => stop.video);
        showStop();
        drawMap();
        openVideo();
      } else playVideo();
      return { done: 'You are in the forest' };
    case 'pause':
      film.pause();
      return { done: 'Paused' };
    case 'play':
      playVideo();
      return { done: 'Playing' };
    case 'go-to': return walkTo(STOPS.findIndex((stop) => stop.zone === value));
    case 'add-to-cart':
      addToCart(currentProduct);
      return { done: 'Added to your cart' };
    case 'ar':
      viewInAr(true);
      return { done: { none: 'Scan the code with your phone', 'other-browser': 'This browser has no AR' }[arMode()] || 'Tap “Open camera” to continue' };
    case 'size':
      showSize(!sizeShown);
      return { done: sizeShown ? 'Size is shown' : 'Size is hidden' };
    case 'turn':
      turnProduct(value);
      return { done: `Turned ${value}` };
    case 'room':
      showRoom(value);
      return { done: `Room: ${ROOMS[value].name}` };
    case 'map': openSheet('map-dialog'); return { done: 'Tap a stop to go there' };
    case 'cart': openCart(); return { done: 'Your cart is open' };
    case 'help': openSheet('help-dialog'); return { done: 'Help is open' };
    case 'sound-on':
    case 'sound-off':
      switchSound(action === 'sound-on');
      return { done: settings.sound ? 'Sound is on' : 'Sound is off' };
    case 'stop-listening': voice.stop(); return { done: 'Voice is off' };
    default: return { problem: 'That is not possible here.' };
  }
}

// The microphone is never left on when the customer leaves the page.
document.addEventListener('visibilitychange', () => { if (document.hidden) voice.stop(); });

// The video waits while the page is hidden.
let resumeVideo = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resumeVideo = !film.paused;
    film.pause();
  } else if (resumeVideo) playVideo();
});

/* ---------- Start ---------- */

/** Without motion sensors, start looking slightly down, towards the furniture. */
const LOOK_DOWN = 0.14;
function lookDown() {
  $('camera').components['look-controls'].pitchObject.rotation.x = -LOOK_DOWN;
}

/** From now on the phone itself decides where the customer looks. */
function useMotionSensors() {
  $('camera').components['look-controls'].pitchObject.rotation.x = 0;
  motionSensors = true;
}

/** iPhones only share the motion sensors after a tap and with permission. */
async function askForMotion() {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  if (!DeviceOrientationEvent.requestPermission) {
    // Android does not ask. Computers have the event too, but without values.
    window.addEventListener('deviceorientation', ({ beta }) => {
      if (beta === null) return;
      useMotionSensors();
      fitCamera();
    }, { once: true });
    return;
  }
  try {
    if (await DeviceOrientationEvent.requestPermission() === 'granted') {
      useMotionSensors();
      scene.emit('deviceorientationpermissiongranted');
    } else toast('Motion is off. Swipe to look around.');
  } catch {
    toast('Motion is off. Swipe to look around.');
  }
}

/** The part of the screen that is not covered by the tools and the panel. */
function freeArea() {
  const area = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const panel = [...document.querySelectorAll('.panel, .intro')].find((el) => el.offsetHeight);
  if (!panel) return area;
  const box = panel.getBoundingClientRect();
  if (box.width > area.right * 0.9) { // panel along the bottom
    area.bottom = box.top;
  } else area.left = box.right; // panel in the corner
  area.top = document.querySelector('.toolbar').getBoundingClientRect().bottom;
  return area;
}

let view = null; // what the camera shows now: field of view, and how far the picture is moved
let viewChange = 0;
/** Changes the view at once, or little by little during a walk, so the picture does not jump. */
function setView(next) {
  const { camera } = scene;
  const show = (now) => {
    view = now;
    camera.fov = now.fov;
    camera.setViewOffset(window.innerWidth, window.innerHeight, now.x, now.y, window.innerWidth, window.innerHeight);
  };
  viewChange += 1;
  if (!view || !walker().move) { show(next); return; }
  const from = view;
  const change = viewChange;
  const begin = performance.now();
  const step = (time) => {
    if (change !== viewChange) return; // a newer change replaced this one
    const t = THREE.MathUtils.clamp((time - begin) / 1200, 0, 1);
    const mix = (key) => from[key] + (next[key] - from[key]) * t * t * (3 - 2 * t);
    show({ fov: mix('fov'), x: mix('x'), y: mix('y') });
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Chooses how much the camera sees and moves the picture, so the furniture fits in the free part of the screen. */
function fitCamera() {
  const { innerWidth: width, innerHeight: height } = window;
  if (!scene.camera) return;
  const EYES = 1.6; // height of the camera, in metres
  const { atan, tan } = Math;
  const { degToRad, radToDeg, clamp } = THREE.MathUtils;
  const area = freeArea();
  const aspect = (area.right - area.left) / height;
  let fov = height > width ? 70 : 55; // portrait screens need a taller view
  let floor = 2.6; // distance to the floor in front of the furniture of a stop
  const { at, look, products } = STOPS[stopIndex];
  // The highest thing that must stay visible: a product, or in the store also its price tag.
  let top = products.length
    ? atan((Math.max(...products.map((id) => PRODUCTS[id].size[2])) / 100 - EYES) / Math.hypot(look[0] - at[0], look[1] - at[1]))
    : null;
  let label = 66;
  if (STOPS[stopIndex].video) { // the screen is higher than the furniture
    top = atan((SCREEN.y + SCREEN.h / 2 - EYES) / (at[1] - SCREEN.z));
    label = 0;
  }

  if (place() === 'video') { // a wider view, with the horizon in the middle of the free part
    setView({ fov: height > width ? 88 : 68, x: -area.left / 2, y: (height - area.top - area.bottom) / 2 });
    return;
  }

  if (currentProduct) {
    // Step back until the whole product fits. If the room is too small for that, widen the view.
    const [w, d, h] = PRODUCTS[currentProduct].size.map((cm) => cm / 100);
    const half = sizeShown ? w / 2 + 0.3 : w * 0.55;
    const distance = clamp(half / (tan(degToRad(fov / 2)) * aspect) + d / 2, 2.9, 3.5);
    $('room-product').object3D.position.set(0, 0, -distance);
    fov = clamp(radToDeg(atan(half / (distance - d / 2) / aspect)) * 2, fov, 88);
    floor = distance - d / 2 - (sizeShown ? 0.3 : 0);
    top = atan((h - EYES) / distance);
    label = 0;
  }

  // Move the picture up until the floor in front of the furniture is at the bottom of the free part…
  const pixels = height / 2 / tan(degToRad(fov / 2));
  const down = motionSensors ? 0 : LOOK_DOWN; // a phone with motion sensors is usually held level
  let up = height / 2 + tan(atan(EYES / floor) - down) * pixels - (area.bottom - 14);
  // …but keep the top of a tall product below the tools.
  if (top !== null) up = Math.min(up, height / 2 - tan(top + down) * pixels - label - area.top - 14);
  setView({ fov, x: -area.left / 2, y: Math.max(up, 0) });
}

async function start() {
  const { renderer } = scene;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // sharp enough, and much lighter on phones
  scene.resize();
  fitCamera();
  window.addEventListener('resize', () => setTimeout(fitCamera)); // after A-Frame has resized the scene
  const panels = new ResizeObserver(fitCamera);
  document.querySelectorAll('.panel, .intro').forEach((el) => panels.observe(el));
  $('sun').getObject3D('light').shadow.normalBias = 0.03;
  setUpPointer(scene.canvas);

  new THREE.TextureLoader().load(ROOMS.loft.photo, (texture) => {
    storeEnvironment = makeEnvironment(renderer, texture);
    texture.dispose();
    if (place() !== 'product') scene.object3D.environment = storeEnvironment;
  });

  lookDown();
  walker().setPath(PATH);
  walker().goTo(STOPS[0], true);
  showStop();
  drawMap();
  drawCart();
  $('rooms').append(...Object.entries(ROOMS).map(([key, room]) => html('button', { class: 'chip', 'data-room': key, 'aria-pressed': 'false', onclick: () => showRoom(key) }, room.name)));

  switchSound(settings.sound);
  applyMovement();
  $('voice-help').append(...HELP.flatMap(([group, phrases]) => [html('dt', {}, group), html('dd', {}, phrases.map((phrase) => `“${phrase}”`).join(', '))]));
  $('motion-note').hidden = !window.matchMedia('(pointer: coarse)').matches;

  const models = buildStore($('store'));
  let done = 0;
  models.forEach((model) => model.then(() => {
    done += 1;
    $('start').textContent = `Loading the store… ${Math.round((done / models.length) * 100)}%`;
  }));
  const results = await Promise.all(models);
  renderer.shadowMap.needsUpdate = true; // nothing moves, so shadows are drawn only once
  if (results.includes(false)) $('load-note').textContent = 'Some furniture could not be loaded. Reload the page to try again.';
  $('start').textContent = 'Enter the store';
  $('start').disabled = false;
}

$('start').addEventListener('click', async () => {
  $('start').disabled = true;
  startSounds(settings.sound); // before anything that waits: sound must start during the tap
  await askForMotion();
  document.body.dataset.mode = 'store';
  setInterval(checkView, 250);
  // The QR code on a computer brings the customer straight to one product.
  const product = new URLSearchParams(window.location.search).get('product');
  if (!Object.hasOwn(PRODUCTS, product ?? '')) {
    goToStop(1);
    return;
  }
  stopIndex = STOPS.findIndex((stop) => stop.products.includes(product));
  showStop();
  drawMap();
  openProduct(product);
});
$('previous').addEventListener('click', () => goToStop(stopIndex - 1));
$('next').addEventListener('click', () => (STOPS[stopIndex].checkout ? openCart() : goToStop(stopIndex + 1)));
$('open-map').addEventListener('click', () => openSheet('map-dialog'));
$('open-cart').addEventListener('click', openCart);
$('close-product').addEventListener('click', backToStore);
$('close-video').addEventListener('click', backToStore);
$('play-video').addEventListener('click', () => (film.paused ? playVideo() : film.pause()));
$('add-to-cart').addEventListener('click', () => addToCart(currentProduct));
$('toggle-size').addEventListener('click', () => showSize(!sizeShown));
$('view-ar').addEventListener('click', () => viewInAr());
$('open-camera').addEventListener('click', () => openCamera(currentProduct));
$('open-help').addEventListener('click', () => openSheet('help-dialog'));
$('sound').addEventListener('click', () => switchSound(!settings.sound));
$('voice').addEventListener('click', () => (['listening', 'loading'].includes(voice.state) ? voice.stop() : voice.start()));
$('find').addEventListener('click', () => { walker().face(target()); $('find').hidden = true; });
document.querySelectorAll('[data-movement]').forEach((button) => button.addEventListener('click', () => chooseMovement(button.dataset.movement)));
onArMissing(() => showArNote('This phone has no AR viewer. Install or update the Google app and try again.'));
onCartChange(drawCart);
document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
  // Close with the button or by tapping outside the sheet.
  if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
}));
document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('close', () => {
  if (!openedSheet()) $('status').prepend($('voice-bar'));
}));

if (scene.hasLoaded) start();
else scene.addEventListener('loaded', start, { once: true });
