/**
 * Shopping cart. It is saved in the browser, so it survives a page reload.
 */
import { PRODUCTS } from './catalog.js';

const KEY = 'furniture-store-cart';
const listeners = [];
let items = read(); // { productId: quantity }

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(Object.entries(saved).filter(([id, n]) => PRODUCTS[id] && Number.isInteger(n) && n > 0));
  } catch {
    return {};
  }
}

function changed() {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private browsing: keep it in memory only */ }
  listeners.forEach((listener) => listener());
}

export const onCartChange = (listener) => { listeners.push(listener); };
export const cartLines = () => Object.entries(items).map(([id, quantity]) => ({ id, quantity, product: PRODUCTS[id] }));
export const cartCount = () => Object.values(items).reduce((sum, n) => sum + n, 0);
export const cartTotal = () => cartLines().reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);

export function changeQuantity(id, amount) {
  const quantity = (items[id] || 0) + amount;
  if (quantity > 0) items[id] = quantity;
  else delete items[id];
  changed();
}

export function emptyCart() {
  items = {};
  changed();
}
