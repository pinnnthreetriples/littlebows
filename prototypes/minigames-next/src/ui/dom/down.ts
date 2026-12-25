// The "down" screen: the game cannot go on, and says why. "No connection": the game does not start without the server's
// numbers (it never shows guessed ones); the screen waits for a tap on RETRY, and tries by itself every 5 s and when the
// phone comes back online. Other reasons do not retry by themselves: nothing to win now (the owner can open the editor
// from there: an empty or a switched off wheel is put right in it), the game switched off (maintenance), the sign-in too
// old (the game is opened from the bot again), or the start failed.
import { shellLook } from "../../design/parts/shell";
import { ready as tgReady } from "../../core/telegram";
import { ApiError, dev, failKind as downKind, type FailKind } from "../../services/api";
import { reloadNow, reloadOnce } from "../../services/reload";
import { retryable } from "../../services/retry";
import { report } from "../../services/errors";
import { type Key } from "../../services/i18n";
import { button, ui } from "./sheet";
import { el, tk } from "./parts";
import { installDomStyles } from "./styles";

export type DownKind = FailKind;

const TEXT: Record<DownKind, [Key, Key | null]> = {
  net: ["net.down", "net.check"],
  empty: ["down.empty", "down.emptyText"],
  off: ["down.off", "down.offText"],
  auth: ["down.auth", null],
  boot: ["down.boot", "net.check"],
  said: ["down.boot", null],
};

interface Screen { root: HTMLElement; h: HTMLElement; p: HTMLElement; c: HTMLElement; b: HTMLButtonElement; ed: HTMLButtonElement; onRetry: () => void }
let screen: Screen | null = null;
const DP = shellLook.downPage, SIDES = ["top", "right", "bottom", "left"];
/** (`safe`: in a window too low for it the page scrolls from its title down; an old WebView without the word just centres) */
const LOOK = `display:grid;place-content:center;place-content:safe center;gap:${DP.gap}px;text-align:center;padding:${SIDES.map((s) => `max(${DP.pad}px,var(--safe-${s},env(safe-area-inset-${s})))`).join(" ")};background:radial-gradient(circle at ${DP.glowAt[0]}% ${DP.glowAt[1]}%,var(--c-violet9),var(--c-violet14) ${DP.glowEnd}%)`;
const TITLE = "margin:0;font:var(--fw-screen-title) var(--fs-screen-title)/var(--lh-screen-title) var(--ff-display);letter-spacing:var(--ls-screen-title);color:var(--c-gold5)";
/** a short code of where the start is (or failed), small under the text: a player can read it out to us */
const CODE = `margin:0;font:${DP.code.size}px/${DP.code.line} ui-monospace,monospace;opacity:${DP.code.alpha}`;

// ---- the start's step: a failed start shows it under «Игра не загрузилась»; the loading screen (in the page itself:
// src/boot/loader.js) turns it into light and shows no code (a newbie took it for a fault) ----
interface Boot { step(name: string, part?: number): void; done(at?: { x: number; y: number; w: number }, gone?: () => void): void; lost(): HTMLElement | null; found(): void }
const bootScreen = (): Boot | undefined => (window as unknown as { lbBoot?: Boot }).lbBoot;
let step = "tg";
/** The step the start is in now (also a performance mark `lb-<step>`); `part`: how much of it is done (0..1). */
export function bootStep(name: string, part?: number): void {
  if (part === undefined) {
    step = name;
    performance.mark(`lb-${name}`);
  }
  bootScreen()?.step(name, part);
}
/** Demo only: `?slow=<s>` holds the start for that long at each step, to watch the loading screen (the bot's page has no demo). */
export const bootNap = (): Promise<void> => {
  const s = Number(dev("slow"));
  return s > 0 ? new Promise((done) => setTimeout(done, s * 1000)) : Promise.resolve();
};
/** Lets the browser paint once before a long piece of work. The loading screen's light runs on the compositor, but an animation
 *  it starts (the last bulbs, the room's full light: lbBoot.step("home")) reaches the compositor only with a painted frame: the
 *  home's building, seconds on a phone, held it back, and the screen stood still at half light, then did it all at once (owner
 *  2026-12-21: «загрузка дерганная»). Two frames: the first is painted with them. A hidden page paints nothing: then a timer. */
export const bootPaint = (): Promise<void> =>
  new Promise((done) => {
    const t = setTimeout(done, PAINT_WAIT_MS);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(t);
      done();
    }));
  });
const PAINT_WAIT_MS = 100; // not-look: how long a page that paints nothing (hidden) waits for its frames
/** The code of a failure: the step, the error's kind and the start of its message (no addresses' query or hash). */
function failCode(e: unknown): string {
  const what = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  return `#${step} ${what.replace(/[?#]\S*/g, "").slice(0, 60)}`;
}
/** The game is up: the loading screen moves onto the home's own foyer (`at`: its place on the screen) and fades. */
export function bootDone(at?: { x: number; y: number; w: number }): void {
  const gone = (): void => {
    performance.mark("lb-cover-gone");
    coverGone();
  };
  const b = bootScreen();
  if (b) b.done(at, gone);
  else gone();
}
let coverGone: () => void;
const cover = new Promise<void>((r) => (coverGone = r));
/** Settles once the loading screen is off the page (at once on a page without one, when the start says it is done): the
 * home's parts come in then, where they are seen, not under the screen. */
export const untilBootGone = (): Promise<void> => cover;
/** what a fatal screen shows now: a later failure does not turn "switched off" into anything else */
let fatalKind: DownKind | null = null;

/** The screen is up. */
export const downShown = (): boolean => screen !== null;

/** The owner's way out of an empty wheel: whether this player has the editor, and what opens it (main.ts). */
let door: { may(): Promise<boolean>; open(): Promise<void> } | null = null;
export const setEditorDoor = (d: typeof door): void => void (door = d);

function build(): Screen {
  if (screen) return screen;
  // the loading scene stays behind the screen, its lights out (no connection is a dark theatre, not a hole in the page)
  const scene = bootScreen()?.lost() ?? null;
  installDomStyles();
  const root = el("section", "dm-screen dm-down");
  root.style.cssText = scene ? `${LOOK};background:none` : LOOK;
  const h = el("h1", "", tk("net.down"));
  h.style.cssText = TITLE;
  const p = el("p");
  p.style.cssText = `margin:0 auto;max-inline-size:${DP.textW}px;text-wrap:balance;opacity:${DP.textAlpha}`;
  const b = button(tk("net.retry"), "gold");
  const c = el("p");
  c.style.cssText = CODE;
  const ed = button(tk("down.editor"), "violet");
  ed.style.display = "none";
  ed.addEventListener("click", async () => {
    // the editor is drawn on the canvas under this screen and under the loading scene it sits in (z-index above the
    // canvas): both step aside; after the editor the page starts over
    (scene ?? root).style.display = "none";
    await door?.open();
  });
  root.append(h, p, b, ed, c);
  (scene ?? ui()).appendChild(root);
  const s: Screen = { root, h, p, c, b, ed, onRetry: () => {} };
  b.addEventListener("click", () => s.onRetry());
  screen = s;
  // the page may still be behind Telegram's loader (it gives way only once the game is up)
  tgReady();
  return s;
}

function show(s: Screen, kind: DownKind, e?: unknown): void {
  const [title, text] = TEXT[kind];
  s.h.textContent = tk(title);
  s.p.textContent = kind === "said" && e instanceof ApiError ? e.message : text ? tk(text) : "";
  s.p.hidden = !s.p.textContent;
  s.c.textContent = kind === "boot" && e !== undefined ? failCode(e) : "";
  s.c.hidden = !s.c.textContent;
  // retrying does not help a game switched off or a sign-in that is too old
  s.b.style.display = kind === "off" || kind === "auth" ? "none" : "";
  s.ed.style.display = "none";
  if (kind === "empty") void door?.may().then((yes) => yes && (s.ed.style.display = ""));
}

/** The game cannot go on: the screen stays until the page is left. "boot": RETRY starts the page over. */
export function fatal(kind: DownKind, e?: unknown): void {
  if (fatalKind === "off" || fatalKind === "auth") return;
  fatalKind = kind;
  // the start broke (not the connection, the switch or the sign-in): Sentry hears of it (services/errors.ts)
  if (kind === "boot") report(e ?? new Error("boot"));
  const s = build();
  show(s, kind, e);
  // (a reload without a connection leaves the player with the browser's error page)
  s.onRetry = () => void reach().then(reloadNow, () => {
    fatalKind = null;
    lostPiece();
  });
}
/** The start broke. Without a connection it is not the game's fault: the screen says so, and the page starts over once it is back. */
export function startBroke(e: unknown): void {
  void reach().then(() => fatal("boot", e), () => lostPiece());
}

/** The owner looks at a failure's screen (his list of screens): the same screen over the page as it is; its button, or a tap
 *  anywhere on it, takes it away. */
export function peekDown(kind: DownKind): void {
  if (fatalKind || screen) return;
  const s = build();
  show(s, kind);
  s.ed.remove(); // the players' screen has no way to the editor
  s.root.addEventListener("click", () => {
    s.root.remove();
    screen = null;
  });
}

/** Does the page's own address answer? (a reload without a connection leaves the player with the browser's error page) */
export async function reach(): Promise<void> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), shellLook.down.reachMs);
  const r = await fetch(location.pathname, { method: "HEAD", cache: "no-store", signal: ctl.signal }).catch(() => null);
  clearTimeout(timer);
  if (!r || retryable(r.status)) throw new ApiError("network", "network");
}
let losing = false, hard = false;
/** A piece of the page did not arrive (a lazy chunk, a bundle of pictures): the page starts over through /next/, once
 * in 30 s; a page that keeps failing shows the "down" screen with RETRY instead. Without a connection there is nothing to start over
 * from: the screen says so and the page starts over once it is back. `mild`: the game goes on without the piece. */
export function lostPiece(e?: unknown, mild = false): void {
  if (e) console.error(e);
  hard ||= !mild;
  if (losing) return; // several pieces are lost together
  losing = true;
  void untilUp(reach).then(() => {
    const needed = hard;
    losing = hard = false;
    if (!reloadOnce() && needed) fatal("boot");
  });
}

/** Runs `job` until it succeeds; while it fails, the screen says why and offers to retry. Only "no connection" retries
 * by itself (every 5 s and when the phone is back online). */
export async function untilUp<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (first) {
    if (fatalKind) return new Promise<T>(() => undefined); // the answer itself has ended the game (api.ts onFatal): its screen stays
    const s = build();
    return await new Promise<T>((resolve) => {
      let busy = false;
      let timer = 0;
      const auto = (on: boolean): void => {
        clearInterval(timer);
        removeEventListener("online", go);
        if (!on) return;
        timer = window.setInterval(() => void go(), shellLook.down.retryMs);
        addEventListener("online", go);
      };
      const say = (e: unknown): void => {
        const kind = downKind(e);
        if (kind === "off" || kind === "auth") {
          auto(false);
          return fatal(kind, e);
        }
        // the page starts over from there (fatal): its button is not this one's any more
        if (fatalKind) return auto(false);
        show(s, kind, e);
        auto(kind === "net");
      };
      async function go(): Promise<void> {
        if (busy || fatalKind) return;
        busy = true;
        s.b.disabled = true;
        try {
          const v = await job();
          auto(false);
          s.root.remove();
          screen = null;
          bootScreen()?.found(); // the lights come back: the rest of the start still goes on
          resolve(v);
        } catch (e) {
          say(e);
        } finally {
          busy = false;
          s.b.disabled = false;
        }
      }
      s.onRetry = () => void go();
      say(first);
    });
  }
}
