/**
 * Custom A-Frame components used by the store.
 */
const { THREE } = AFRAME;
const loader = new THREE.GLTFLoader();
const modelCache = new Map();

/** Loads a .glb only once. Copies share the same geometry and textures. */
export function loadModel(src) {
  if (!modelCache.has(src)) {
    modelCache.set(src, new Promise((resolve, reject) => {
      loader.load(src, (gltf) => resolve(gltf.scene), undefined, reject);
    }));
  }
  return modelCache.get(src);
}

/** <a-entity store-model="src: file.glb"> – a glTF model that casts and receives shadows. */
AFRAME.registerComponent('store-model', {
  schema: { src: { type: 'string' } },
  async update() {
    const { src } = this.data;
    if (this.el.getObject3D('mesh')) this.el.removeObject3D('mesh');
    if (!src) return;
    try {
      const model = (await loadModel(src)).clone();
      if (this.data.src !== src) return; // another model was requested meanwhile
      model.traverse((node) => {
        if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
      });
      this.el.setObject3D('mesh', model);
      this.el.emit('store-model-loaded');
    } catch (error) {
      console.error('Could not load', src, error);
      this.el.emit('store-model-error');
    }
  },
});

/** Soft dark spot under a piece of furniture, so it does not look like it is floating. */
let blobTexture;
AFRAME.registerComponent('contact-shadow', {
  schema: { width: { default: 1 }, depth: { default: 1 }, opacity: { default: 0.5 } },
  update() {
    if (!blobTexture) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(0,0,0,1)');
      gradient.addColorStop(0.55, 'rgba(0,0,0,.55)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
      blobTexture = new THREE.CanvasTexture(canvas);
    }
    const { width, depth, opacity } = this.data;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 1.45, depth * 1.6),
      new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, opacity, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.012;
    mesh.renderOrder = 1;
    this.el.setObject3D('shadow', mesh);
  },
});

/**
 * A 360° photo around the customer. The same photo also lights the furniture,
 * so its colours and reflections match the room.
 */
AFRAME.registerComponent('room-photo', {
  schema: { src: { type: 'string' }, yaw: { default: 0 } },
  update() {
    const { src, yaw } = this.data;
    if (!src) return;
    new THREE.TextureLoader().load(src, (texture) => {
      if (this.data.src !== src) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      this.clear();
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(40, 48, 32).scale(-1, 1, 1),
        // The photos are a little dark, so they are shown 1.5 times brighter.
        new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(1.5), toneMapped: false }),
      );
      mesh.rotation.y = THREE.MathUtils.degToRad(yaw);
      this.el.setObject3D('photo', mesh);
      this.environment = makeEnvironment(this.el.sceneEl.renderer, texture);
      this.el.emit('room-photo-loaded', { environment: this.environment, yaw });
    }, undefined, () => this.el.emit('room-photo-error'));
  },
  clear() {
    const old = this.el.getObject3D('photo');
    if (old) { old.material.map.dispose(); old.material.dispose(); old.geometry.dispose(); this.el.removeObject3D('photo'); }
    if (this.environment) { this.environment.dispose(); this.environment = null; }
  },
  remove() { this.clear(); },
});

/** Turns a 360° photo into a light source for the 3D models. */
export function makeEnvironment(renderer, texture) {
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromEquirectangular(texture).texture;
  generator.dispose();
  return environment;
}

/**
 * Walks the camera rig along the route.
 * While walking the customer can still look around freely.
 */
AFRAME.registerComponent('path-walker', {
  init() {
    this.move = null;
    this.distance = 0;
    this.targetYaw = 0;
    this.turning = false;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  },

  /** @param {number[][]} path corner points [x, z] */
  setPath(path) {
    this.points = path.map(([x, z]) => new THREE.Vector2(x, z));
    this.lengths = [0];
    for (let i = 1; i < path.length; i++) {
      this.lengths.push(this.lengths[i - 1] + this.points[i].distanceTo(this.points[i - 1]));
    }
  },

  /** Position after walking `distance` metres along the route. */
  pointAt(distance) {
    const total = this.lengths[this.lengths.length - 1];
    const d = Math.min(Math.max(distance, 0), total);
    let i = 1;
    while (i < this.lengths.length - 1 && d > this.lengths[i]) i++;
    const t = (d - this.lengths[i - 1]) / (this.lengths[i] - this.lengths[i - 1]);
    return this.points[i - 1].clone().lerp(this.points[i], t);
  },

  /** Distance along the route of the point closest to [x, z]. */
  distanceOf([x, z]) {
    const p = new THREE.Vector2(x, z);
    let best = { gap: Infinity, distance: 0 };
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1];
      const ab = this.points[i].clone().sub(a);
      const t = Math.min(Math.max(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0), 1);
      const gap = a.clone().addScaledVector(ab, t).distanceTo(p);
      if (gap < best.gap) best = { gap, distance: this.lengths[i - 1] + ab.length() * t };
    }
    return best.distance;
  },

  /** Angle of the rig that makes the customer face `target` right now. */
  yawTowards(from, target) {
    const heading = Math.atan2(from.x - target.x, from.y - target.y);
    return heading - this.cameraYaw;
  },

  /** @returns {Promise<boolean>} true when the customer arrives, false if another walk replaced this one */
  goTo(stop, instant = false) {
    const camera = this.el.querySelector('[camera]').object3D;
    this.cameraYaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
    if (this.move) this.move.resolve(false);

    const from = this.distance;
    const to = this.distanceOf(stop.at);
    const length = Math.abs(to - from);
    const look = new THREE.Vector2(...stop.look);

    if (instant || this.reducedMotion.matches || length < 0.01) {
      this.move = null;
      this.distance = to;
      this.place();
      this.targetYaw = this.yawTowards(this.pointAt(to), look);
      this.el.object3D.rotation.y = this.targetYaw;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const duration = Math.min(Math.max(length / 1.7, 1.1), 6) * 1000;
      this.move = { from, to, length, look, duration, time: 0, resolve };
      this.turning = true;
    });
  },

  /** Stops walking and turning at once. */
  stop() {
    if (this.move) this.move.resolve(false);
    this.move = null;
    this.turning = false;
  },

  place() {
    const p = this.pointAt(this.distance);
    this.el.object3D.position.set(p.x, 0, p.y);
  },

  tick(time, delta) {
    const { move } = this;
    if (move) {
      move.time += delta;
      const t = Math.min(move.time / move.duration, 1);
      const eased = t * t * (3 - 2 * t);
      this.distance = move.from + (move.to - move.from) * eased;
      this.place();

      const here = this.pointAt(this.distance);
      const left = Math.abs(move.to - this.distance);
      // On long walks face the direction of the route, then turn to the furniture.
      if (move.length > 3.6 && left > 1.6) {
        const ahead = this.pointAt(this.distance + Math.sign(move.to - move.from) * 1.6);
        if (ahead.distanceTo(here) > 0.05) this.targetYaw = this.yawTowards(here, ahead);
      } else {
        this.targetYaw = this.yawTowards(here, move.look);
      }
      if (t === 1) { this.move = null; move.resolve(true); }
    }
    if (this.turning) {
      const { rotation } = this.el.object3D;
      const difference = Math.atan2(Math.sin(this.targetYaw - rotation.y), Math.cos(this.targetYaw - rotation.y));
      rotation.y += difference * (1 - Math.exp(-delta / 260));
      if (!move && Math.abs(difference) < 0.002) this.turning = false;
    }
  },
});
