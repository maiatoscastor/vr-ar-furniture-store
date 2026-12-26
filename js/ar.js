/**
 * Augmented Reality on iPhone and iPad.
 *
 * Safari on iOS does not offer AR through WebXR, so the store uses AR Quick Look,
 * the AR viewer built into iOS. It finds the floor with the camera and shows the
 * furniture at its real size, without printed markers.
 */
import { PRODUCTS, arUrl, formatPrice, formatSize } from './catalog.js';

/** True when the browser can open AR Quick Look. */
export const arSupported = () => {
  const { relList } = document.createElement('a');
  return Boolean(relList && relList.supports && relList.supports('ar'));
};

/**
 * Opens the camera with the product at real size.
 * @param {string} id product id
 * @param {() => void} onAddToCart called when "Add to cart" is tapped inside the AR view
 */
export function openInAr(id, onAddToCart) {
  const product = PRODUCTS[id];
  const options = [
    'allowsContentScaling=0', // the size is the point of this view, so it cannot be changed
    `callToAction=${encodeURIComponent('Add to cart')}`,
    `checkoutTitle=${encodeURIComponent(product.name)}`,
    `checkoutSubtitle=${encodeURIComponent(formatSize(product.size))}`,
    `price=${encodeURIComponent(formatPrice(product.price))}`,
  ].join('&');

  // iOS only opens AR from a link with rel="ar" whose first child is an image.
  const link = document.createElement('a');
  link.rel = 'ar';
  link.href = `${arUrl(id)}#${options}`;
  link.appendChild(document.createElement('img'));
  link.style.display = 'none';
  document.body.appendChild(link);
  link.addEventListener('message', (event) => {
    if (event.data === '_apple_ar_quicklook_button_tapped') onAddToCart();
  });
  link.click();
  // The link must stay on the page while AR is open, so only the previous one is removed.
  if (openInAr.previous) openInAr.previous.remove();
  openInAr.previous = link;
}
