/**
 * Builds the 3D store from the floor plan in store-layout.js.
 */
import { PRODUCTS, modelUrl, formatPrice } from './catalog.js';
import {
  BOUNDS, WALL_HEIGHT, PATH, WALLS, PANELS, RUGS, PLACEMENTS, DECOR, PRINTS, SIGNS, DIRECTIONS, COUNTER, SCREEN,
} from './store-layout.js';

const { THREE } = AFRAME;
const FONT = '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';
const INK = '#1d2523';

/** Creates an A-Frame entity with the given components. */
function entity(parent, components = {}, className = '') {
  const el = document.createElement('a-entity');
  Object.entries(components).forEach(([name, value]) => el.setAttribute(name, value));
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

/** Draws on a canvas and returns it as a texture. Used for signs, prints and arrows. */
function drawTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addMesh(parent, name, geometry, material, { cast = false, receive = true, className = '' } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  const el = entity(parent, {}, className);
  el.setObject3D(name, mesh);
  return mesh;
}

function floorTexture(url, repeatX, repeatY) {
  const texture = new THREE.TextureLoader().load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}

function buildShell(root) {
  const width = BOUNDS.x1 - BOUNDS.x0;
  const depth = BOUNDS.z1 - BOUNDS.z0;
  const middle = (BOUNDS.z1 + BOUNDS.z0) / 2;

  const floor = addMesh(root, 'mesh', new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: floorTexture('assets/textures/laminate.jpg', width / 2.4, depth / 2.4), roughness: 0.62 }));
  floor.position.z = middle;

  // The dining room has its own floor.
  const dining = addMesh(root, 'mesh', new THREE.PlaneGeometry(9.8, 3.9).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: floorTexture('assets/textures/herringbone.jpg', 9.8 / 1.8, 3.9 / 1.8), roughness: 0.55 }));
  dining.position.set(1.1, 0.002, -0.6);

  const ceiling = addMesh(root, 'mesh', new THREE.PlaneGeometry(width, depth).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#f1eee7', roughness: 1 }), { receive: false });
  ceiling.position.set(0, WALL_HEIGHT, middle);

  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#eeebe3', roughness: 0.95 });
  const skirtingMaterial = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.6 });
  WALLS.forEach(({ x, z, w, d }) => {
    // Walls are also tappable (with no action), so furniture cannot be tapped through them.
    addMesh(root, 'mesh', new THREE.BoxGeometry(w, WALL_HEIGHT, d), wallMaterial, { cast: d > 1 && d < 3, className: 'tappable' })
      .position.set(x, WALL_HEIGHT / 2, z);
    addMesh(root, 'mesh', new THREE.BoxGeometry(w + 0.03, 0.09, d + 0.03), skirtingMaterial)
      .position.set(x, 0.045, z);
  });
  PANELS.forEach(({ x0, x1, z, color }) => {
    addMesh(root, 'mesh', new THREE.PlaneGeometry(x1 - x0, WALL_HEIGHT - 0.09),
      new THREE.MeshStandardMaterial({ color, roughness: 0.95 }))
      .position.set((x0 + x1) / 2, (WALL_HEIGHT + 0.09) / 2, z);
  });

  RUGS.forEach(({ x, z, w, d, color, border, round }) => {
    const map = drawTexture(512, 512, (ctx, size) => {
      ctx.fillStyle = border;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = color;
      if (round) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size * 0.47, 0, 7); ctx.fill(); } else ctx.fillRect(14, 14, size - 28, size - 28);
      // Fine lines that look like woven fabric.
      ctx.fillStyle = 'rgba(0,0,0,.05)';
      for (let i = 0; i < size; i += 6) { ctx.fillRect(0, i, size, 2); ctx.fillRect(i, 0, 2, size); }
    });
    const geometry = round ? new THREE.CircleGeometry(w / 2, 48) : new THREE.PlaneGeometry(w, d);
    if (round) geometry.scale(1, d / w, 1);
    addMesh(root, 'mesh', geometry.rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 1 }))
      .position.set(x, 0.008, z);
  });

  // Ceiling spots: a dark ring with a bright disc.
  const ring = new THREE.MeshStandardMaterial({ color: '#2b302e', roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: '#fff6e2', toneMapped: false });
  for (const z of [5.6, 0.4, -5.2]) {
    for (let x = -5; x <= 5; x += 2) {
      addMesh(root, 'mesh', new THREE.CylinderGeometry(0.09, 0.09, 0.12, 20), ring).position.set(x, WALL_HEIGHT - 0.06, z);
      addMesh(root, 'mesh', new THREE.CircleGeometry(0.07, 20).rotateX(Math.PI / 2), glow).position.set(x, WALL_HEIGHT - 0.125, z);
    }
  }
}

/** The route: a light strip on the floor with arrows. */
function buildPath(root) {
  const width = 1.25;
  const strip = new THREE.MeshStandardMaterial({ color: '#dcd9d1', roughness: 0.75 });
  const arrow = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: drawTexture(128, 128, (ctx) => {
      ctx.strokeStyle = 'rgba(29,37,35,.55)';
      ctx.lineWidth = 17;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(26, 82); ctx.lineTo(64, 44); ctx.lineTo(102, 82); ctx.stroke();
    }),
  });
  for (let i = 1; i < PATH.length; i++) {
    const [ax, az] = PATH[i - 1];
    const [bx, bz] = PATH[i];
    const length = Math.hypot(bx - ax, bz - az);
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    addMesh(root, 'mesh', new THREE.PlaneGeometry(alongX ? length + width : width, alongX ? width : length + width).rotateX(-Math.PI / 2), strip)
      .position.set((ax + bx) / 2, 0.004 + i * 0.0004, (az + bz) / 2);

    const angle = Math.atan2(-(bx - ax), -(bz - az));
    const count = Math.max(1, Math.round(length / 1.6));
    for (let n = 0; n < count; n++) {
      const t = (n + 0.5) / count;
      const mesh = addMesh(root, 'mesh', new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2), arrow, { receive: false });
      mesh.position.set(ax + (bx - ax) * t, 0.011, az + (bz - az) * t);
      mesh.rotation.y = angle;
    }
  }
}

function buildSigns(root) {
  SIGNS.forEach(({ text, number, x, z }) => {
    const map = drawTexture(768, 192, (ctx, w, h) => {
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, w, h);
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f0b48c';
      ctx.font = `700 104px ${FONT}`;
      ctx.fillText(number, 44, h / 2 + 4);
      ctx.fillStyle = '#fff';
      ctx.font = `600 92px ${FONT}`;
      ctx.fillText(text, 138, h / 2 + 4, w - 170);
    });
    const face = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    const side = new THREE.MeshStandardMaterial({ color: INK });
    addMesh(root, 'mesh', new THREE.BoxGeometry(1.6, 0.4, 0.04), [side, side, side, side, face, side]).position.set(x, 2.36, z);
    [-0.6, 0.6].forEach((dx) => addMesh(root, 'mesh', new THREE.CylinderGeometry(0.006, 0.006, 0.54), side).position.set(x + dx, 2.83, z));
  });
}

/** Painted wall with the number, name and direction of the next room. */
function buildDirections(root) {
  DIRECTIONS.forEach(({ text, number, arrow, x, z, yaw, color }) => {
    const map = drawTexture(1024, 768, (ctx, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ctx.strokeStyle = '#fff';
      ctx.font = `700 420px ${FONT}`;
      ctx.fillText(number, 60, 400);
      ctx.font = `600 124px ${FONT}`;
      ctx.fillText(text, 68, 650, w - 136);
      // Arrow, drawn pointing right and mirrored when the route turns left.
      ctx.translate(710, 250);
      if (arrow === 'left') ctx.scale(-1, 1);
      ctx.lineWidth = 46;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-170, 0); ctx.lineTo(170, 0);
      ctx.moveTo(50, -120); ctx.lineTo(170, 0); ctx.lineTo(50, 120);
      ctx.stroke();
    });
    const mesh = addMesh(root, 'mesh', new THREE.PlaneGeometry(1.8, 1.35), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
    mesh.position.set(x, 1.55, z);
    mesh.rotation.y = THREE.MathUtils.degToRad(yaw);
  });
}

/** Simple abstract print: a sun, two hills and a line. */
function drawPrint(ctx, w, h, [paper, a, b, c], seed) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const m = w * 0.1;
  ctx.save();
  ctx.beginPath(); ctx.rect(m, m, w - 2 * m, h - 2 * m); ctx.clip();
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = a;
  ctx.beginPath(); ctx.arc(w * (0.3 + 0.13 * seed % 0.5), h * 0.36, w * 0.19, 0, 7); ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.ellipse(w * (seed % 2 ? 0.2 : 0.85), h * 1.02, w * 0.75, h * 0.42, 0, 0, 7); ctx.fill();
  ctx.fillStyle = b;
  ctx.beginPath(); ctx.ellipse(w * (seed % 2 ? 0.95 : 0.15), h * 1.08, w * 0.7, h * 0.34, 0, 0, 7); ctx.fill();
  ctx.restore();
}

function buildPrints(root) {
  const frame = new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.5 });
  PRINTS.forEach(({ x, y, z, w, h, colors, seed }) => {
    const map = drawTexture(384, Math.round((384 * h) / w), (ctx, cw, ch) => drawPrint(ctx, cw, ch, colors, seed));
    addMesh(root, 'mesh', new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.03), frame, { cast: true }).position.set(x, y, z);
    addMesh(root, 'mesh', new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.8 })).position.set(x, y, z + 0.017);
  });
}

/** Screen with a picture of the 360° video. The label is at the top, where the price tag in front does not cover it. */
function buildScreen(root) {
  const { x, y, z, w, h } = SCREEN;
  const map = drawTexture(1024, 576, () => {});
  const picture = new Image();
  picture.onload = () => {
    const ctx = map.image.getContext('2d');
    ctx.drawImage(picture, 0, 82);
    ctx.fillStyle = INK; // solid, so the text can be read on top of any picture
    ctx.fillRect(0, 0, 1024, 164);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(180, 34); ctx.lineTo(180, 130); ctx.lineTo(264, 82); ctx.fill();
    ctx.font = `700 116px ${FONT}`;
    ctx.fillText('360° video', 300, 123);
    map.needsUpdate = true;
  };
  picture.src = 'assets/video/waterfall-screen.jpg';
  addMesh(root, 'mesh', new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.05), new THREE.MeshStandardMaterial({ color: '#15191a', roughness: 0.4 }), { cast: true })
    .position.set(x, y, z);
  const screen = addMesh(root, 'mesh', new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }), { receive: false, className: 'tappable' });
  screen.position.set(x, y, z + 0.027);
  screen.el.dataset.video = 'true';
}

function buildCounter(root) {
  const { x, z, w, d, h } = COUNTER;
  const body = new THREE.MeshStandardMaterial({ color: '#c9a67c', roughness: 0.7 });
  const top = new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: INK, roughness: 0.4 });
  addMesh(root, 'mesh', new THREE.BoxGeometry(w, h, d), body, { cast: true }).position.set(x, h / 2, z);
  addMesh(root, 'mesh', new THREE.BoxGeometry(w + 0.08, 0.05, d + 0.08), top, { cast: true }).position.set(x, h + 0.025, z);
  const screen = addMesh(root, 'mesh', new THREE.BoxGeometry(0.42, 0.28, 0.025), dark, { cast: true });
  screen.position.set(x + 0.5, h + 0.24, z);
  screen.rotation.x = -0.25;
  addMesh(root, 'mesh', new THREE.CylinderGeometry(0.02, 0.09, 0.12), dark).position.set(x + 0.5, h + 0.1, z);

  const target = entity(root, {
    geometry: { primitive: 'box', width: w, height: 1.5, depth: d },
    material: { opacity: 0, transparent: true, depthWrite: false },
    position: { x, y: 0.75, z },
  }, 'tappable');
  target.dataset.checkout = 'true';
}

/** Puts every product and decoration item in place. Returns one promise per 3D model. */
function buildFurniture(root) {
  const loading = [];
  const track = (el) => loading.push(new Promise((resolve) => {
    el.addEventListener('store-model-loaded', () => resolve(true), { once: true });
    el.addEventListener('store-model-error', () => resolve(false), { once: true });
  }));

  PLACEMENTS.forEach(({ id, x, z, yaw = 0, tag }) => {
    const product = PRODUCTS[id];
    const [w, d, h] = product.size.map((cm) => cm / 100);
    const holder = entity(root, { position: { x, y: 0, z }, rotation: { x: 0, y: yaw, z: 0 }, 'contact-shadow': { width: w, depth: d } });
    const model = entity(holder, { rotation: { x: 0, y: product.yaw, z: 0 } });
    track(model);
    model.setAttribute('store-model', { src: modelUrl(id) });

    // Invisible box around the furniture: easier to tap and faster to test than the real shape.
    const target = entity(holder, {
      geometry: { primitive: 'box', width: w, height: h, depth: d },
      material: { opacity: 0, transparent: true, depthWrite: false },
      position: { x: 0, y: h / 2, z: 0 },
    }, 'tappable');
    target.dataset.product = id;

    if (tag) {
      const label = entity(root, { position: { x, y: h + 0.04, z: z + Math.min(d / 2, 0.3) } }, 'tappable');
      label.setAttribute('price-tag', { name: product.name, price: formatPrice(product.price) });
      label.dataset.product = id;
    }
  });

  DECOR.forEach(({ id, x, y, z, yaw = 0, scale = 1 }) => {
    const el = entity(root, { position: { x, y, z }, rotation: { x: 0, y: yaw, z: 0 }, scale: { x: scale, y: scale, z: scale } });
    track(el);
    el.setAttribute('store-model', { src: `assets/decor/${id}.glb` });
  });
  return loading;
}

/**
 * @param {Element} root empty entity that will hold the store
 * @returns {Promise<boolean>[]} one promise per model, false when a model failed to load
 */
export function buildStore(root) {
  buildShell(root);
  buildPath(root);
  buildSigns(root);
  buildPrints(root);
  buildDirections(root);
  buildCounter(root);
  buildScreen(root);
  return buildFurniture(root);
}
