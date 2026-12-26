/**
 * Voice commands: what the customer can say and what it means.
 *
 * The words are the same as on the buttons, so nobody has to learn them.
 */
import { PRODUCTS } from './catalog.js';

/** Words that name each product. The first one is shown in the help. */
const SPOKEN_NAMES = {
  sofa_02: 'sofa',
  modern_coffee_table_01: 'coffee table',
  modern_arm_chair_01: 'armchair',
  modern_wooden_cabinet: 'sideboard',
  round_wooden_table_01: 'dining table',
  dining_chair_02: 'dining chair',
  drawer_cabinet: 'shelf with drawers',
  mid_century_lounge_chair: 'lounge chair',
  metal_office_desk: 'desk',
  wooden_display_shelves_01: 'cube shelf',
};

const names = Object.values(SPOKEN_NAMES);

/** Everything the recogniser listens for. A short list is recognised much better than free speech. */
export const PHRASES = [
  'next', 'go back', 'back to store', 'close', 'help',
  ...names.flatMap((name) => [`open ${name}`, `open the ${name}`]),
  'add to cart', 'see it in my home', 'show size', 'turn left', 'turn right',
  'loft', 'empty room', 'studio',
  'watch the video', 'open the waterfall', 'pause', 'play',
  'go to living room', 'go to dining room', 'go to office', 'go to checkout',
  'open map', 'open the map', 'open cart', 'open the cart',
  'sound off', 'sound on', 'stop listening',
];

/** The list in the help panel. */
export const HELP = [
  ['Walk', ['next', 'go back', 'go to the office']],
  ['Furniture', ['open the sofa', 'turn left', 'show size', 'studio', 'back to store']],
  ['360° video', ['watch the video', 'pause', 'play', 'back to store']],
  ['Buy', ['see it in my home', 'add to cart', 'open the cart']],
  ['Anywhere', ['open the map', 'sound off', 'close', 'help', 'stop listening']],
];

/** Products whose spoken name contains one of the words that were heard. */
function matchProducts(heard) {
  const scores = Object.entries(SPOKEN_NAMES).map(([id, name]) => {
    const words = name.split(' ').filter((word) => word !== 'with');
    return { id, hits: words.filter((word) => heard.has(word)).length, complete: words.every((word) => heard.has(word)) };
  }).filter(({ hits }) => hits > 0);
  const complete = scores.filter((score) => score.complete);
  if (complete.length === 1) return [complete[0].id];
  // One word that only one product has is enough: "coffee", "lounge", "cube"…
  const best = Math.max(0, ...scores.map(({ hits }) => hits));
  return scores.filter(({ hits }) => hits === best).map(({ id }) => id);
}

/**
 * Turns what was heard into an action.
 * People do not speak like a machine, so the important words are enough: "to cart" is "add to cart".
 *
 * @param {string} text words from the recogniser; "[unk]" stands for something it does not know
 * @returns {{ action: string, value?: string } | { choices: string[] } | null}
 *   `choices` are product ids when more than one could be meant; null when it is not a command
 */
export function understand(text) {
  const words = text.split(' ').filter(Boolean);
  const heard = new Set(words.filter((word) => word !== '[unk]' && word !== 'the'));
  const has = (...list) => list.every((word) => heard.has(word));
  if (!heard.size) return null;

  if (has('stop') || has('listening')) return { action: 'stop-listening' };
  if (has('sound')) return heard.has('on') ? { action: 'sound-on' } : { action: 'sound-off' };
  if (has('turn') || has('left') || has('right')) {
    if (has('left')) return { action: 'turn', value: 'left' };
    if (has('right')) return { action: 'turn', value: 'right' };
    return null;
  }
  if (has('show') || has('size')) return { action: 'size' };
  if (has('go') && !has('back')) {
    const place = [['living', 'Living room'], ['dining', 'Dining room'], ['office', 'Office'], ['checkout', 'Checkout']]
      .find(([word]) => heard.has(word));
    return place ? { action: 'go-to', value: place[1] } : null;
  }
  if (has('watch') || has('video') || has('waterfall')) return { action: 'video' };
  if (has('open')) {
    if (has('map')) return { action: 'map' };
    if (has('cart')) return { action: 'cart' };
    const products = matchProducts(heard);
    if (products.length === 1) return { action: 'open', value: products[0] };
    return products.length ? { choices: products } : null;
  }
  if (has('store') || (has('back') && !words.includes('[unk]'))) return { action: heard.has('store') ? 'back-to-store' : 'back' };
  if (has('add') || has('to', 'cart')) return { action: 'add-to-cart' };
  if (has('home') || has('see', 'it')) return heard.has('empty') ? { action: 'room', value: 'living' } : { action: 'ar' };
  if (has('empty')) return { action: 'room', value: 'living' };

  // Single words are only a command when nothing else was said, so a conversation does not trigger them.
  if (words.length > 2 || words.includes('[unk]')) return null;
  if (has('next')) return { action: 'next' };
  if (has('close')) return { action: 'close' };
  if (has('pause')) return { action: 'pause' };
  if (has('play')) return { action: 'play' };
  if (has('help')) return { action: 'help' };
  if (has('loft')) return { action: 'room', value: 'loft' };
  if (has('studio')) return { action: 'room', value: 'studio' };
  return null;
}

/** Examples for the moment, shown while the store is listening. */
export function suggestions(place, { products, video }) {
  if (place === 'product') return ['turn left', 'add to cart'];
  if (place === 'video') return ['pause', 'back to store'];
  if (video) return ['next', 'watch the video'];
  return products.length ? ['next', `open the ${SPOKEN_NAMES[products[0]]}`] : ['next', 'open the map'];
}

export const spokenName = (id) => SPOKEN_NAMES[id] || PRODUCTS[id].name;
