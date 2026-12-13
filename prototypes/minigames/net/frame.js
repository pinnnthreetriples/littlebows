// WHO IS ABOVE US. Our pages sometimes lie in each other's iframes (a sheet over the wheel, the wheel on the home
// screen). In Telegram Web the whole Mini App lies in Telegram's own iframe too: that page above is not ours, we may
// neither read it nor steer it, and a page of ours there must behave as if it stood on its own.

/** This page lies inside another page of ours. */
export const OURS = (() => {
  try {
    return window.parent !== window && !!window.parent.location.origin;
  } catch {
    return false; // a foreign page above us
  }
})();
/** The outermost window we may steer from here: our own page above us, or this page. */
export const UP = OURS ? window.parent : window;

/** Leaves this page for `url`, replacing it in the history. A page that lies in another page of ours (the chest over the wheel) asks that page to
 * go (it navigates itself: wheel/chest.js answers "leave"); if nothing has happened in a moment it steers the page above directly. */
export function leaveTo(url) {
  const to = new URL(url, location.href).href;
  if (!OURS) return location.replace(to);
  UP.postMessage({ type: "leave", url: to }, location.origin);
  setTimeout(() => UP.location.replace(to), 1200);
}

let paying = 0;
/** A Stars invoice of this page is open in Telegram's sheet right now (the page is not at rest meanwhile: ds/rest.js). */
export const payBusy = () => paying > 0;

/** Opens a payment link inside Telegram. A Stars invoice (`invoice`) opens in Telegram's own sheet and resolves true when paid; any
 * other link (CryptoBot) opens as a Telegram link or a page and resolves false: it is paid out of our sight. */
export function openPay(url, invoice = false) {
  const app = UP.Telegram?.WebApp ?? window.Telegram?.WebApp;
  if (invoice && app?.openInvoice) {
    paying++;
    return new Promise((ok) =>
      app.openInvoice(url, (status) => {
        paying--;
        ok(status === "paid");
      }),
    );
  }
  if (/^https:\/\/t\.me\//.test(url) && app?.openTelegramLink) app.openTelegramLink(url);
  else if (app?.openLink) app.openLink(url);
  else (OURS ? UP : window).location.href = url;
  return Promise.resolve(false);
}
