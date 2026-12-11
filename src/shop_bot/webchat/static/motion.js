// How the chat moves. A live change gets one short, quiet motion (opacity and a few pixels of
// travel); nothing moves while the page opens or puts back the last visit: `motion.on` is set
// once the chat is on screen (chat.js reveal). Durations and easing are chat.css's tokens
// (--dur-*, --ease-*, --lift, --shrink): with reduced motion they shorten and nothing travels, a
// change only fades. A change never waits for a motion: a new one cuts the playing one short.

const root = document.documentElement;
const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
export const motion = { on: false };
let cached = null;
lessMotion.addEventListener("change", () => { cached = null; });

function tokens() {
  if (cached) return cached;
  const style = getComputedStyle(root);
  const read = (name) => style.getPropertyValue(name).trim();
  cached = {
    fast: parseFloat(read("--dur-fast")) || 120,
    base: parseFloat(read("--dur-base")) || 180,
    slow: parseFloat(read("--dur-slow")) || 220,
    out: read("--ease-out") || "ease-out",
    lift: parseFloat(read("--lift")) || 0,
    shrink: parseFloat(read("--shrink")) || 1,
  };
  return cached;
}

const moving = () => motion.on && !document.hidden;

// Something that came: it fades in, rising by --lift (only fades with reduced motion).
export function enter(element, duration = tokens().base) {
  const { out, lift, shrink } = tokens();
  element.animate(
    [{ opacity: 0, transform: `translateY(${lift}px) scale(${shrink})` }, { opacity: 1, transform: "none" }],
    { duration, easing: out },
  );
}

let generation = 0;
const named = new Set(); // what the transitions gave a name: cleared when the last one ends
let updating = false; // while a view transition's DOM change runs
let waiting = null; // a transition whose DOM change has not run yet: {updates, done}
let playing = null; // the view transition on screen
let cut = false; // a tap ended it: its click goes to what is under the finger

// A tap never waits for a motion. While the feed moves it takes no pointer (the browser shows its
// snapshots), so a tap ends the motion at once and its click is given to what it was aimed at.
addEventListener("pointerdown", () => {
  cut = Boolean(playing);
  playing?.skipTransition();
}, true);
addEventListener("click", (event) => {
  if (!cut) return;
  cut = false;
  const aimed = document.elementFromPoint(event.clientX, event.clientY);
  if (!aimed || aimed === event.target || !event.target.contains(aimed)) return;
  event.stopPropagation();
  aimed.click();
}, true);

// The DOM change `update` as one view transition of `scope` (the feed). `plan.old()` and
// `plan.new()` give view-transition-names to what is in sight before and after, and return what
// they named; the browser moves each named thing from its old place to its new. The transition is
// scoped to the feed where the browser can (Chrome 147+): the rest of the page stays live and it
// is clipped to the feed. Elsewhere it is the document's, its layer clipped to the feed (html.vt-doc
// and --vt-clip, chat.css): the header and the composer stay live and nothing slides over them.
// Without view transitions, or with
// reduced motion, the change is made at once and what came (`plan.came()`) fades in. A change
// that comes before the last one is drawn joins it, so changes are always drawn in order.
// Resolves once the DOM is changed.
export function transition(scope, update, plan) {
  if (waiting) {
    waiting.updates.push(update);
    return waiting.done;
  }
  if (!moving()) {
    update();
    return Promise.resolve();
  }
  const scoped = typeof scope.startViewTransition === "function";
  if (lessMotion.matches || !(scoped || document.startViewTransition)) {
    update();
    for (const element of plan.came()) enter(element, tokens().fast);
    return Promise.resolve();
  }
  return start(scope, scoped, update, plan);
}

function start(scope, scoped, update, plan) {
  const mine = ++generation;
  const batch = { updates: [update], done: null };
  for (const element of plan.old()) named.add(element);
  const run = () => {
    if (waiting === batch) waiting = null;
    updating = true;
    try {
      for (const change of batch.updates) change();
    } finally {
      updating = false;
    }
    for (const element of plan.new()) named.add(element);
    if (!scoped) clip(scope);
  };
  if (!scoped) root.classList.add("vt-doc");
  let shift;
  try {
    shift = scoped ? scope.startViewTransition(run) : document.startViewTransition(run);
  } catch (error) {
    run(); // the browser refused: the change is made at once
    root.classList.remove("vt-doc");
    reportError(error);
    return Promise.resolve();
  }
  waiting = batch;
  playing = shift;
  shift.ready.catch(() => {}); // cut short by the next change: nothing to report
  shift.finished.catch(() => {}).finally(() => {
    if (playing === shift) playing = null;
    if (mine !== generation) return; // a newer transition owns the names now
    for (const element of named) {
      element.style.viewTransitionName = "";
      element.style.viewTransitionClass = "";
    }
    named.clear();
    root.classList.remove("vt-doc");
    root.style.removeProperty("--vt-clip");
  });
  batch.done = shift.updateCallbackDone.catch((error) => reportError(error));
  return batch.done;
}

// A document-wide transition draws above the whole page: its layer is cut to the feed's box.
function clip(scope) {
  const box = scope.getBoundingClientRect();
  root.style.setProperty("--vt-clip", `inset(${box.top}px 0 ${innerHeight - box.bottom}px 0)`);
}

let sliding = null; // the composer's slide that plays: {animations, ghost}

function endSlide() {
  if (!sliding) return;
  for (const animation of sliding.animations) animation.finish();
  sliding.ghost?.remove();
  sliding = null;
}

// A still copy of the keyboard where it is: it goes down with the composer as the real one hides.
function still(keyboard) {
  const ghost = keyboard.cloneNode(true);
  ghost.removeAttribute("id");
  ghost.classList.add("ghost");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.top = `${keyboard.offsetTop}px`;
  ghost.style.left = `${keyboard.offsetLeft}px`;
  ghost.style.width = `${keyboard.offsetWidth}px`;
  return ghost;
}

// The composer changes height (the bot's keyboard opens or closes): the chat keeps its distance
// from the composer, as in Telegram, and the composer and the chat slide from where they were to
// where they are, by transform only. A keyboard that closes is hidden at once and a still copy
// of it goes down with the composer. Inside a view transition the feed is the transition's: only
// the composer slides. Reduced motion: a keyboard that opens fades in, nothing slides.
export function resize(composer, feed, keyboard, change) {
  endSlide();
  if (!moving()) return change();
  const was = !keyboard.classList.contains("hidden");
  const mark = feed.lastElementChild; // the bottom of the chat: where the messages are
  const bar = composer.getBoundingClientRect().top;
  const chat = mark?.getBoundingClientRect().top ?? 0;
  const gap = feed.scrollHeight - feed.scrollTop - feed.clientHeight;
  const ghost = was && !lessMotion.matches ? still(keyboard) : null;
  change();
  if (!updating) feed.scrollTop = feed.scrollHeight - feed.clientHeight - gap;
  const shown = !keyboard.classList.contains("hidden");
  if (lessMotion.matches) {
    if (shown && !was) enter(keyboard, tokens().fast);
    return;
  }
  if (ghost && !shown) composer.append(ghost);
  const { slow, out } = tokens();
  const animations = [];
  const glide = (element, dy) => {
    if (Math.abs(dy) < 0.5) return;
    const frames = [{ transform: `translateY(${dy}px)` }, { transform: "none" }];
    animations.push(element.animate(frames, { duration: slow, easing: out }));
  };
  glide(composer, bar - composer.getBoundingClientRect().top);
  if (mark && !updating) glide(feed, chat - mark.getBoundingClientRect().top);
  const mine = { animations, ghost: ghost?.isConnected ? ghost : null };
  sliding = mine;
  Promise.allSettled(animations.map((a) => a.finished)).then(() => {
    if (sliding === mine) endSlide();
  });
}

// Overlays, menus, the «down» button: shown at once (their CSS animation plays), hidden with a
// short fade (.closing) that never holds a tap: a closing thing takes no pointer.
export function show(element) {
  element.classList.remove("closing");
  element.classList.remove("hidden");
}

export function hide(element) {
  if (element.classList.contains("hidden") || element.classList.contains("closing")) return;
  if (!moving()) {
    element.classList.add("hidden");
    return;
  }
  element.classList.add("closing");
  const gone = () => {
    if (!element.classList.contains("closing")) return; // shown again meanwhile
    element.classList.remove("closing");
    element.classList.add("hidden");
  };
  const playing = element.getAnimations({ subtree: true });
  if (!playing.length) return gone();
  Promise.race([
    Promise.allSettled(playing.map((a) => a.finished)),
    new Promise((resolve) => setTimeout(resolve, tokens().slow + 100)),
  ]).then(gone);
}

export const toggle = (element, shown) => (shown ? show(element) : hide(element));
