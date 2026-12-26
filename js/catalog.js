/**
 * Product catalogue.
 *
 * - id     file name in assets/models (.glb, used in the store) and assets/ar (.usdz, used in AR)
 * - size   width, depth and height in centimetres, measured from the 3D model
 * - yaw    rotation (degrees) that makes the front of the model face the customer
 *
 * Prices are fictional.
 */
export const PRODUCTS = {
  sofa_02: { name: 'Leather sofa', price: 749, size: [181, 82, 71], yaw: 0 },
  modern_coffee_table_01: { name: 'Coffee table', price: 189, size: [120, 60, 39], yaw: 90 },
  modern_arm_chair_01: { name: 'Armchair', price: 329, size: [82, 99, 102], yaw: 0 },
  modern_wooden_cabinet: { name: 'Slatted sideboard', price: 459, size: [244, 52, 68], yaw: 0 },
  round_wooden_table_01: { name: 'Round dining table', price: 399, size: [106, 106, 76], yaw: 0 },
  dining_chair_02: { name: 'Dining chair', price: 119, size: [43, 58, 97], yaw: 0 },
  drawer_cabinet: { name: 'Shelf with drawers', price: 349, size: [114, 49, 188], yaw: 0 },
  mid_century_lounge_chair: { name: 'Lounge chair', price: 589, size: [101, 119, 117], yaw: 0 },
  metal_office_desk: { name: 'Steel desk', price: 279, size: [200, 95, 79], yaw: 0 },
  wooden_display_shelves_01: { name: 'Cube shelf', price: 159, size: [108, 37, 156], yaw: -90 },
};

/** Real rooms (360° photos) where a product can be tried before using AR. */
export const ROOMS = {
  // photoYaw turns the photo so that an empty part of the room is in front of the customer.
  loft: { name: 'Loft', photo: 'assets/rooms/loft.jpg', photoYaw: 31 },
  living: { name: 'Empty room', photo: 'assets/rooms/living.jpg', photoYaw: 72 },
  studio: { name: 'Studio', photo: 'assets/rooms/studio.jpg', photoYaw: -101 },
};

export const modelUrl = (id) => `assets/models/${id}.glb`;
export const arUrl = (id) => `assets/ar/${id}.usdz`;
export const formatPrice = (value) => `€${value.toLocaleString('en-GB')}`;
export const formatSize = ([w, d, h]) => `W ${w} × D ${d} × H ${h} cm`;
