// The shop's picture (.ava.bot in chat.css). Its first frame (avatar-still.webp, 3 KB) paints with
// the page; the animated one (avatar.webp, 90 KB) is fetched once the page has loaded, `after` has
// settled (the sign-in's own downloads) and the page is idle, and once decoded it fades in over
// the still, in the same box: the first paint never waits for it, and nothing blinks or moves
// when it comes.

const MOVING = new URL("./avatar.webp", import.meta.url).href;
const IDLE_WAIT = 2000; // ms: at the latest, a busy page still gets it

async function swap() {
  const picture = new Image();
  picture.src = MOVING;
  try {
    await picture.decode();
  } catch {
    return; // the still stays
  }
  document.documentElement.classList.add("ava-moving");
}

export function animateAvatar(after = Promise.resolve()) {
  const idle = () => {
    if ("requestIdleCallback" in window) requestIdleCallback(swap, { timeout: IDLE_WAIT });
    else setTimeout(swap, 200); // Safari before 18.4
  };
  const loaded = document.readyState === "complete"
    ? Promise.resolve()
    : new Promise((resolve) => addEventListener("load", resolve, { once: true }));
  Promise.all([loaded, after]).then(idle);
}
