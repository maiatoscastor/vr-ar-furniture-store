/**
 * Connects the 3D store with the buttons and panels on the page.
 *
 * The page has three modes (data-mode on <body>):
 *   intro   start screen over the entrance of the store
 *   store   walking along the route
 *   product one product in a 360° room, ready to open in AR
 */
import './components.js';
import { makeEnvironment } from './components.js';
import { PRODUCTS, ROOMS, modelUrl, formatPrice, formatSize } from './catalog.js';
import { STOPS, PATH, WALLS, BOUNDS } from './store-layout.js';
import { buildStore } from './store.js';
import { arMode, openInAr, onArMissing } from './ar.js';
import { cartLines, cartCount, cartTotal, changeQuantity, emptyCart, onCartChange } from './cart.js';

const { THREE } = AFRAME;
const $ = (id) => document.getElementById(id);
const scene = document.querySelector('a-scene');

let stopIndex = 0;
let currentProduct = null;
let currentRoom = 'loft';
let storeEnvironment = null;
let motionSensors = false; // true when the phone itself controls where the customer looks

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
function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2400);
}

function addToCart(id) {
  changeQuantity(id, 1);
  toast(`${PRODUCTS[id].name} added to cart`);
}

/* ---------- Walking through the store ---------- */

const walker = () => $('rig').components['path-walker'];

function showStop() {
  const stop = STOPS[stopIndex];
  $('zone').textContent = stop.zone;
  $('stop-products').replaceChildren(...stop.products.map((id) => html('button', { class: 'product-row', onclick: () => openProduct(id) },
    html('span', { class: 'product-row-name' }, PRODUCTS[id].name),
    html('span', { class: 'price' }, formatPrice(PRODUCTS[id].price)),
    html('span', { class: 'view' }, 'View in 3D'))));

  $('previous').disabled = stopIndex === 0;
  $('next').textContent = stop.checkout ? 'Open cart' : `Next: ${STOPS[stopIndex + 1].name}`;
}

async function goToStop(index) {
  stopIndex = index;
  showStop();
  drawMap();
  await walker().goTo(STOPS[index]);
}

/** Taps on furniture: walk there first if it is far away, otherwise open it. */
function onTap(target) {
  const { product, checkout } = target.dataset;
  if (checkout) {
    if (STOPS[stopIndex].checkout) openCart();
    else goToStop(STOPS.findIndex((stop) => stop.checkout));
  } else if (product) {
    if (STOPS[stopIndex].products.includes(product)) openProduct(product);
    else goToStop(STOPS.findIndex((stop) => stop.products.includes(product)));
  }
}

/* ---------- Product in a 360° room ---------- */

function openProduct(id) {
  currentProduct = id;
  const product = PRODUCTS[id];
  const [w, d] = product.size.map((cm) => cm / 100);
  document.body.dataset.mode = 'product';
  $('product-name').textContent = product.name;
  $('product-price').textContent = formatPrice(product.price);
  $('product-size').textContent = formatSize(product.size);
  $('ar-note').hidden = true;
  $('hint').hidden = false;

  $('store').object3D.visible = false;
  $('room').object3D.visible = true;
  $('room-model').setAttribute('rotation', { x: 0, y: product.yaw, z: 0 });
  $('room-model').setAttribute('store-model', { src: modelUrl(id) });

  const holder = $('room-product');
  holder.object3D.rotation.y = -0.45;
  holder.setAttribute('contact-shadow', { width: w, depth: d, opacity: 0.6 });

  const rig = $('rig').object3D;
  const cameraYaw = new THREE.Euler().setFromQuaternion($('camera').object3D.quaternion, 'YXZ').y;
  walker().stop();
  rig.position.set(0, 0, 0);
  rig.rotation.y = -cameraYaw; // the product appears in front, wherever the phone points
  showRoom(currentRoom);
  fitCamera();
}

function showRoom(key) {
  currentRoom = key;
  $('rooms').querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', button.dataset.room === key));
  const { photo, photoYaw } = ROOMS[key];
  $('room-photo').setAttribute('room-photo', { src: photo, yaw: photoYaw });
}

function closeProduct() {
  currentProduct = null;
  document.body.dataset.mode = 'store';
  $('hint').hidden = true;
  $('room').object3D.visible = false;
  $('store').object3D.visible = true;
  scene.object3D.environment = storeEnvironment;
  scene.object3D.environmentIntensity = 1;
  walker().goTo(STOPS[stopIndex], true);
  fitCamera();
}

$('room-photo').addEventListener('room-photo-loaded', ({ detail }) => {
  if (document.body.dataset.mode !== 'product') return;
  scene.object3D.environment = detail.environment;
  scene.object3D.environmentIntensity = 1.7;
  scene.object3D.environmentRotation.y = THREE.MathUtils.degToRad(detail.yaw + 180);
});
$('room-photo').addEventListener('room-photo-error', () => toast('This room could not be loaded. Try another one.'));

/* ---------- Touch and mouse on the 3D scene ---------- */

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
  const { product, checkout } = object ? object.el.dataset : {};
  return product || checkout ? object.el : null;
}

/**
 * Store: a tap picks furniture, a drag looks around.
 * Product: dragging the furniture turns it, dragging anywhere else looks around.
 */
function setUpPointer(canvas) {
  const mode = () => document.body.dataset.mode;
  // Capture phase: this has to run before the look-controls of A-Frame.
  canvas.addEventListener('pointerdown', (event) => {
    Object.assign(pointer, { down: true, moved: false, turning: false, x: event.clientX, y: event.clientY });
    if (mode() !== 'product') return;
    aim(event);
    // Test against the bounding box: thin legs would be hard to grab with a finger.
    pointer.turning = raycaster.ray.intersectsBox(new THREE.Box3().setFromObject($('room-model').object3D));
    $('camera').setAttribute('look-controls', { touchEnabled: !pointer.turning, mouseEnabled: !pointer.turning });
  }, true);

  window.addEventListener('pointermove', (event) => {
    if (!pointer.down) {
      if (event.pointerType === 'mouse' && event.target === canvas) canvas.style.cursor = mode() === 'store' && pick(event) ? 'pointer' : '';
      return;
    }
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) pointer.moved = true;
    if (!pointer.turning) return;
    $('room-product').object3D.rotation.y += (event.clientX - pointer.x) * 0.011;
    pointer.x = event.clientX;
    $('hint').hidden = true;
  });

  const release = (event) => {
    if (!pointer.down) return;
    pointer.down = false;
    if (pointer.turning) {
      pointer.turning = false;
      $('camera').setAttribute('look-controls', { touchEnabled: true, mouseEnabled: true });
    } else if (event.type === 'pointerup' && !pointer.moved && mode() === 'store') {
      const target = pick(event);
      if (target) onTap(target);
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}

function showArNote(message) {
  $('ar-note').textContent = message;
  $('ar-note').hidden = false;
}

function viewInAr() {
  const id = currentProduct;
  const mode = arMode();
  if (mode === 'none') openOnPhone(id);
  else if (mode === 'other-browser') showArNote('This browser cannot open the camera view. Open this page in Safari on iPhone, or in Chrome on Android.');
  else openInAr(id, () => addToCart(id));
}

/** Computers have no AR: a QR code opens the same product on the phone. */
async function openOnPhone(id) {
  const address = new URL(window.location.pathname, window.location.origin);
  address.searchParams.set('product', id);
  $('phone-link').href = address.href;
  $('phone-link').textContent = address.host + address.pathname;
  $('phone-dialog').showModal();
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
    const go = () => { $('map-dialog').close(); goToStop(index); };
    dot.addEventListener('click', go);
    dot.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); go(); } });
    map.append(dot);
  });
  $('map').replaceChildren(map, html('p', { class: 'muted' }, `You are at: ${STOPS[stopIndex].name}. Tap a dot to walk there.`));
}

/* ---------- Cart ---------- */

function openCart() {
  drawCart();
  $('cart-dialog').showModal();
}

function drawCart() {
  const count = cartCount();
  $('cart-count').textContent = count;
  $('cart-count').hidden = count === 0;
  $('open-cart').setAttribute('aria-label', count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart, empty');
  $('cart-title').textContent = 'Your cart';

  if (!count) {
    $('cart-content').replaceChildren(html('p', { class: 'muted' }, 'Your cart is empty. Open a product in the store and add it here.'));
    return;
  }
  const lines = cartLines().map(({ id, quantity, product }) => html('li', {},
    html('div', { class: 'line-name' }, product.name, html('span', { class: 'muted' }, formatPrice(product.price * quantity))),
    html('div', { class: 'stepper' },
      html('button', { 'aria-label': `Remove one ${product.name}`, onclick: () => changeQuantity(id, -1) }, '−'),
      html('span', {}, String(quantity)),
      html('button', { 'aria-label': `Add one ${product.name}`, onclick: () => changeQuantity(id, 1) }, '+'))));
  $('cart-content').replaceChildren(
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
    html('button', { class: 'button primary wide', onclick: () => { $('cart-dialog').close(); goToStop(0); } }, 'Back to the entrance'),
  );
}

/* ---------- Start ---------- */

/** Without motion sensors, start looking slightly down, towards the furniture. */
function lookDown() {
  $('camera').components['look-controls'].pitchObject.rotation.x = -0.14;
}

/** iPhones only share the motion sensors after a tap and with permission. */
/** From now on the phone itself decides where the customer looks. */
function useMotionSensors() {
  $('camera').components['look-controls'].pitchObject.rotation.x = 0;
  motionSensors = true;
}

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
    } else toast('Swipe to look around');
  } catch {
    toast('Swipe to look around');
  }
}

/**
 * Portrait screens need a taller view, landscape screens a narrower one.
 * On phones the picture is also moved up, so the bottom panel does not cover the furniture.
 */
function fitCamera() {
  const { innerWidth: width, innerHeight: height } = window;
  const { camera } = scene;
  if (!camera) return;
  camera.fov = height > width ? 70 : 55;
  if (currentProduct) {
    // Step back until the whole product fits. If the room is too small for that, widen the view.
    const [w, d] = PRODUCTS[currentProduct].size.map((cm) => cm / 100);
    const aspect = width / height;
    const halfView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect;
    const distance = THREE.MathUtils.clamp((w * 0.55) / halfView + d / 2, 2.9, 3.5);
    $('room-product').object3D.position.set(0, 0, -distance);
    const needed = (w * 0.55) / (distance - d / 2) / aspect;
    camera.fov = Math.min(Math.max(camera.fov, THREE.MathUtils.radToDeg(Math.atan(needed)) * 2), 88);
  }
  const panel = [...document.querySelectorAll('.panel, .intro')].find((el) => el.offsetHeight);
  const covered = panel && panel.offsetWidth > width * 0.9 ? panel.offsetHeight : 0;
  // A phone is usually held level, but furniture is low: raise the picture a little more.
  const raise = motionSensors ? height * 0.09 : 0;
  camera.setViewOffset(width, height, 0, covered / 2 + raise, width, height);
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
    if (document.body.dataset.mode !== 'product') scene.object3D.environment = storeEnvironment;
  });

  lookDown();
  walker().setPath(PATH);
  walker().goTo(STOPS[0], true);
  showStop();
  drawMap();
  drawCart();
  $('rooms').append(...Object.entries(ROOMS).map(([key, room]) => html('button', { class: 'chip', 'data-room': key, 'aria-pressed': 'false', onclick: () => showRoom(key) }, room.name)));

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
  await askForMotion();
  document.body.dataset.mode = 'store';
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
$('open-map').addEventListener('click', () => $('map-dialog').showModal());
$('open-cart').addEventListener('click', openCart);
$('close-product').addEventListener('click', closeProduct);
$('add-to-cart').addEventListener('click', () => addToCart(currentProduct));
$('view-ar').addEventListener('click', viewInAr);
onArMissing(() => showArNote('This phone has no AR viewer. Install or update the Google app and try again.'));
onCartChange(drawCart);
document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
  // Close with the button or by tapping outside the sheet.
  if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
}));

if (scene.hasLoaded) start();
else scene.addEventListener('loaded', start, { once: true });
