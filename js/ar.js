/**
 * Augmented Reality: the furniture at real size, on the customer's own floor.
 *
 * No browser on iPhone offers AR through WebXR, so the store opens the AR viewer that
 * each phone already has. Both find the floor with the camera, without printed markers:
 *   iPhone and iPad  AR Quick Look, with the .usdz file
 *   Android          Scene Viewer (part of the Google app), with the .glb file
 */
import { PRODUCTS, arUrl, modelUrl, formatPrice, formatSize } from './catalog.js';

const NO_AR = '#no-ar'; // Android comes back to the page with this when it has no AR viewer

/** An iPad says it is a Mac, but a Mac has no touch screen. */
const isAppleMobile = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Chrome, Edge, Firefox, the Google app and DuckDuckGo on iPhone open AR, but do not announce it. */
const isOtherAppleBrowser = () => /CriOS|EdgiOS|FxiOS|GSA|DuckDuckGo|Ddg/.test(navigator.userAgent);

/**
 * How this device can show AR.
 * @returns {'quick-look' | 'scene-viewer' | 'other-browser' | 'none'}
 *   'other-browser' is a phone with AR where this browser cannot open it
 */
export function arMode() {
  const agent = navigator.userAgent;
  if (isAppleMobile()) {
    const { relList } = document.createElement('a');
    const announced = Boolean(relList && relList.supports && relList.supports('ar'));
    return announced || isOtherAppleBrowser() ? 'quick-look' : 'other-browser';
  }
  if (/Android/i.test(agent) && !/OculusBrowser/.test(agent)) {
    return /Firefox/i.test(agent) ? 'other-browser' : 'scene-viewer';
  }
  return 'none';
}

/** True when AR has its own "Add to cart" button, which only Safari passes on to the page. */
export const arHasCartButton = () => arMode() === 'quick-look' && !isOtherAppleBrowser();

/**
 * Opens the camera with the product at real size. Must be called from a tap.
 * @param {string} id product id
 * @param {() => void} onAddToCart called when "Add to cart" is tapped inside the AR view (Safari)
 */
export function openInAr(id, onAddToCart) {
  if (arMode() === 'scene-viewer') openSceneViewer(id);
  else openQuickLook(id, onAddToCart);
}

function openQuickLook(id, onAddToCart) {
  const product = PRODUCTS[id];
  const options = ['allowsContentScaling=0']; // the size is the point of this view, so it cannot be changed
  if (arHasCartButton()) {
    options.push(
      `callToAction=${encodeURIComponent('Add to cart')}`,
      `checkoutTitle=${encodeURIComponent(product.name)}`,
      `checkoutSubtitle=${encodeURIComponent(formatSize(product.size))}`,
      `price=${encodeURIComponent(formatPrice(product.price))}`,
    );
  }

  // iOS only opens AR from a link with rel="ar" whose first child is an image.
  const link = document.createElement('a');
  link.rel = 'ar';
  link.href = `${arUrl(id)}#${options.join('&')}`;
  link.appendChild(document.createElement('img'));
  link.style.display = 'none';
  document.body.appendChild(link);
  link.addEventListener('message', (event) => {
    if (event.data === '_apple_ar_quicklook_button_tapped') onAddToCart();
  });
  link.click();
  // The link must stay on the page while AR is open, so only the previous one is removed.
  if (openQuickLook.previous) openQuickLook.previous.remove();
  openQuickLook.previous = link;
}

/** The link that starts Scene Viewer. It downloads the model itself, so it needs the full address. */
function sceneViewerLink(id) {
  const back = new URL(window.location.href);
  back.hash = '';
  const options = new URLSearchParams({
    link: back.href, // the "Visit" button of the viewer
    file: new URL(modelUrl(id), window.location.href).href,
    mode: 'ar_preferred', // phones without AR still show the model in 3D
    title: PRODUCTS[id].name,
    resizable: 'false',
  });
  back.hash = NO_AR;
  return `intent://arvr.google.com/scene-viewer/1.2?${options}#Intent;scheme=https;`
    + 'package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;'
    + `S.browser_fallback_url=${encodeURIComponent(back.href)};end;`;
}

function openSceneViewer(id) {
  const link = document.createElement('a');
  link.href = sceneViewerLink(id);
  link.click();
}

/** Calls back when an Android phone turns out to have no AR viewer. */
export function onArMissing(callback) {
  window.addEventListener('hashchange', () => {
    if (window.location.hash !== NO_AR) return;
    window.history.back(); // removes the mark from the address
    callback();
  });
}
