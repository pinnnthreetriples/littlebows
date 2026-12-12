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
