/**
 * Floor plan of the store, seen from above. All values are metres.
 * x grows to the right and z grows towards the entrance.
 *
 *        z = -8.2  +------------------------------+
 *                  |  OFFICE            CHECKOUT  |
 *                  |  6 ---> 7 ---> 8 ---> 9      |
 *        z = -2.6  |  ^   +-----------------------+
 *                  |  |      DINING               |
 *                  |  +--- 5 <--- 4 <-----+       |
 *        z =  3.0  +----------------------+   ^   |
 *                  |  LIVING ROOM             |   |
 *                  |  0 -> 1 -> 2 -> 3 -------+   |
 *        z =  8.4  +------------------------------+
 */
export const WALL_HEIGHT = 3.1;
export const BOUNDS = { x0: -6, x1: 6, z0: -8.2, z1: 8.4 };

/** The route painted on the floor. */
export const PATH = [[-4.9, 7.1], [4.9, 7.1], [4.9, 2.1], [-4.9, 2.1], [-4.9, -3.6], [4.4, -3.6]];

/**
 * Stops along the route. `at` is where the customer stands (always on PATH),
 * `look` is the point they face when they arrive.
 */
export const STOPS = [
  { name: 'Entrance', zone: 'Welcome', at: [-4.9, 7.1], look: [-2.6, 3.2], products: [] },
  { name: 'Sofa corner', zone: 'Living room', at: [-3.4, 7.1], look: [-3.4, 3], products: ['sofa_02', 'modern_coffee_table_01'] },
  { name: 'Armchair', zone: 'Living room', at: [-1.2, 7.1], look: [-1.1, 3], products: ['modern_arm_chair_01'] },
  { name: 'Sideboard', zone: 'Living room', at: [2, 7.1], look: [2, 3], products: ['modern_wooden_cabinet'] },
  { name: 'Dining table', zone: 'Dining room', at: [2.8, 2.1], look: [2.8, -2], products: ['round_wooden_table_01', 'dining_chair_02'] },
  { name: 'Shelf with drawers', zone: 'Dining room', at: [-1.6, 2.1], look: [-1.6, -2], products: ['drawer_cabinet'] },
  { name: 'Lounge chair', zone: 'Office', at: [-4.9, -2.8], look: [-4.7, -7], products: ['mid_century_lounge_chair'], video: true },
  { name: 'Desk', zone: 'Office', at: [-2.2, -3.6], look: [-2.2, -7], products: ['metal_office_desk'] },
  { name: 'Cube shelf', zone: 'Office', at: [0.5, -3.6], look: [0.5, -7], products: ['wooden_display_shelves_01'] },
  { name: 'Checkout', zone: 'Checkout', at: [4.3, -3.6], look: [4.3, -7], products: [], checkout: true },
];

/** Walls: centre x/z, width (x) and depth (z). */
export const WALLS = [
  { x: 0, z: 8.46, w: 12.24, d: 0.12 }, // front
  { x: 0, z: -8.26, w: 12.24, d: 0.12 }, // back
  { x: -6.06, z: 0.1, w: 0.12, d: 16.6 }, // left
  { x: 6.06, z: 0.1, w: 0.12, d: 16.6 }, // right
  { x: -1.1, z: 3, w: 9.8, d: 0.12 }, // living | dining, opening on the right
  { x: 1.1, z: -2.6, w: 9.8, d: 0.12 }, // dining | office, opening on the left
  { x: 0.1, z: 3.9, w: 0.12, d: 1.8 }, // short walls that separate the room sets
  { x: 0.4, z: -1.7, w: 0.12, d: 1.8 },
  { x: 2.1, z: -7.3, w: 0.12, d: 1.8 },
];

/** Painted part of a wall, facing the customer (+z). */
export const PANELS = [
  { x0: -6, x1: 0.04, z: 3.07, color: '#8c9c86' },
  { x0: 0.16, x1: 3.8, z: 3.07, color: '#d8c6a4' },
  { x0: 0.46, x1: 6, z: -2.53, color: '#b9765a' },
  { x0: -3.8, x1: 0.34, z: -2.53, color: '#e3dccd' },
  { x0: -6, x1: 2.04, z: -8.19, color: '#7f8f9c' },
  { x0: 2.16, x1: 6, z: -8.19, color: '#30403c' },
];

export const RUGS = [
  { x: -3.4, z: 4.5, w: 3, d: 1.9, color: '#e6ddcc', border: '#b4a68c' },
  { x: 2.8, z: -0.7, w: 2.7, d: 2.7, color: '#6d5147', border: '#4d3831', round: true },
  { x: -4.7, z: -6.5, w: 1.9, d: 1.9, color: '#d9d2c4', border: '#8d877a', round: true },
];

/** Furniture for sale. `tag` shows the price tag; `yaw` is added to the catalogue yaw. */
export const PLACEMENTS = [
  { id: 'sofa_02', x: -3.4, z: 3.62, tag: true },
  { id: 'modern_coffee_table_01', x: -3.4, z: 4.75, tag: true },
  { id: 'modern_arm_chair_01', x: -1.1, z: 4.25, yaw: -28, tag: true },
  { id: 'modern_wooden_cabinet', x: 2, z: 3.4, tag: true },
  { id: 'round_wooden_table_01', x: 2.8, z: -0.7, tag: true },
  { id: 'dining_chair_02', x: 2.02, z: -0.7, yaw: 90, tag: false },
  { id: 'dining_chair_02', x: 3.58, z: -0.7, yaw: -90, tag: true },
  { id: 'dining_chair_02', x: 2.8, z: -1.48, yaw: 0, tag: false },
  { id: 'drawer_cabinet', x: -1.6, z: -2.25, tag: true },
  { id: 'mid_century_lounge_chair', x: -4.7, z: -6.5, yaw: 25, tag: true },
  { id: 'metal_office_desk', x: -2.2, z: -7.6, tag: true },
  { id: 'wooden_display_shelves_01', x: 0.5, z: -7.95, tag: true },
];

/** Decoration, not for sale. */
export const DECOR = [
  { id: 'potted_plant_02', x: -5.35, y: 0, z: 3.7, scale: 1.25 },
  { id: 'potted_plant_02', x: 4.95, y: 0, z: -2.05, scale: 1.25, yaw: 120 },
  { id: 'potted_plant_02', x: 1.5, y: 0, z: -7.7, scale: 1.1, yaw: 60 },
  { id: 'potted_plant_02', x: -3.3, y: 0, z: -2.1, scale: 1, yaw: 200 },
  { id: 'fancy_picture_frame_01', x: 2, y: 1.75, z: 3.08, scale: 2 },
  { id: 'wall_clock', x: 1.4, y: 1.8, z: -2.52, scale: 1.7 },
  { id: 'ceramic_vase_01', x: 1.2, y: 0.68, z: 3.4 },
  { id: 'ceramic_vase_01', x: 1.42, y: 0.68, z: 3.36, scale: 0.7 },
  { id: 'ceramic_vase_01', x: 3.6, y: 1, z: -6.6 },
  { id: 'classic_laptop', x: -2.25, y: 0.788, z: -7.6, scale: 0.55 },
  { id: 'desk_lamp_arm_01', x: -1.45, y: 0.83, z: -7.75, yaw: -60 },
  // Lamps hang from the ceiling (the top of the model is at y = 1.17).
  { id: 'modern_ceiling_lamp_01', x: -5.2, y: 1.93, z: 4.1 },
  { id: 'modern_ceiling_lamp_01', x: 4.9, y: 1.93, z: -1.3 },
  { id: 'modern_ceiling_lamp_01', x: -5.65, y: 1.93, z: -7.6 },
];

/** Framed prints on the walls, drawn in code (see drawPrint in store.js). */
export const PRINTS = [
  { x: -4.15, y: 1.62, z: 3.09, w: 0.6, h: 0.84, colors: ['#efe6d6', '#c8653c', '#2f3f3a', '#d9a85b'], seed: 1 },
  { x: -3.4, y: 1.62, z: 3.09, w: 0.6, h: 0.84, colors: ['#efe6d6', '#2f3f3a', '#d9a85b', '#c8653c'], seed: 2 },
  { x: -2.65, y: 1.62, z: 3.09, w: 0.6, h: 0.84, colors: ['#efe6d6', '#d9a85b', '#c8653c', '#2f3f3a'], seed: 3 },
  { x: 4.3, y: 1.6, z: -2.51, w: 0.7, h: 0.98, colors: ['#f3eadb', '#30403c', '#e0b06a', '#8c9c86'], seed: 4 },
  { x: -2.7, y: 1.65, z: -8.17, w: 0.7, h: 0.5, colors: ['#eef0ee', '#30403c', '#b9765a', '#7f8f9c'], seed: 2 },
];

/** Signs hanging from the ceiling. */
export const SIGNS = [
  { text: 'Living room', number: 1, x: -3.4, z: 3.5 },
  { text: 'Dining room', number: 2, x: 2.8, z: -2.1 },
  { text: 'Office', number: 3, x: -2.2, z: -7.8 },
  { text: 'Checkout', number: 4, x: 4.3, z: -7.8 },
];

/** Large painted directions where the route turns. `yaw` is the direction the wall faces. */
export const DIRECTIONS = [
  { text: 'Dining room', number: 2, arrow: 'left', x: 5.93, z: 7.1, yaw: -90, color: '#b9765a' },
  { text: 'Office', number: 3, arrow: 'left', x: -5.93, z: 2.1, yaw: 90, color: '#5f707e' },
  { text: 'Checkout', number: 4, arrow: 'left', x: 5.93, z: -4.2, yaw: -90, color: '#30403c' },
];

/** Screen on the wall, above the lounge chair and its price tag. It opens the 360° video. */
export const SCREEN = { x: -4.6, y: 2.08, z: -8.17, w: 1.7, h: 0.956 };

export const COUNTER = { x: 4.3, z: -6.6, w: 2.2, d: 0.7, h: 0.95 };
