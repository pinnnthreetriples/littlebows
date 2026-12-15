// The "down" screen: the game cannot go on, and says why. "No connection": the game does not start without the server's
// numbers (it never shows guessed ones); the screen waits for a tap on RETRY, and tries by itself every 5 s and when the
// phone comes back online. Other reasons do not retry by themselves: nothing to win now, the game switched off (the
// old Mini App opens instead), the sign-in too old (the game is opened from the bot again), or the start failed.
import { shellLook } from "../../design/parts/shell";
import { ready as tgReady } from "../../core/telegram";
import { ApiError, failKind as downKind, type FailKind } from "../../services/api";
import { OFF_REDIRECT_MS, reloadNow, reloadOnce, toOldApp } from "../../services/reload";
import type { Key } from "../../services/i18n";
import { button, ui } from "./sheet";
import { el, tk } from "./parts";
import { installDomStyles } from "./styles";

export type DownKind = FailKind;

const TEXT: Record<DownKind, [Key, Key | null]> = {
  net: ["net.down", "net.check"],
  empty: ["down.empty", "down.emptyText"],
  off: ["down.off", null],
  auth: ["down.auth", null],
  boot: ["down.boot", "net.check"],
  said: ["down.boot", null],
};

interface Screen { root: HTMLElement; h: HTMLElement; p: HTMLElement; b: HTMLButtonElement; onRetry: () => void }
let screen: Screen | null = null;
/** what a fatal screen shows now: a later failure does not turn "switched off" into anything else */
let fatalKind: DownKind | null = null;

function build(): Screen {
  if (screen) return screen;
  installDomStyles();
  const root = el("section", "dm-screen dm-down");
  root.style.cssText = "display:grid;place-content:center;gap:16px;text-align:center;padding:24px;background:radial-gradient(circle at 50% 35%,var(--c-violet9),var(--c-violet14) 70%)";
  const h = el("h1", "", tk("net.down"));
  h.style.cssText = "margin:0;font:var(--fw-screen-title) var(--fs-screen-title)/var(--lh-screen-title) var(--ff-display);color:var(--c-gold5)";
  const p = el("p");
  p.style.cssText = "margin:0 auto;max-inline-size:300px;opacity:.85";
  const b = button(tk("net.retry"), "gold");
  root.append(h, p, b);
  ui().appendChild(root);
  const s: Screen = { root, h, p, b, onRetry: () => {} };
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
  // retrying does not help a game switched off or a sign-in that is too old
  s.b.style.display = kind === "off" || kind === "auth" ? "none" : "";
}

/** The game cannot go on: the screen stays until the page is left. "boot": RETRY starts the page over; "off": the old
 * Mini App opens by itself after a moment. */
export function fatal(kind: DownKind, e?: unknown): void {
  if (fatalKind === "off" || fatalKind === "auth") return;
  fatalKind = kind;
  const s = build();
  show(s, kind, e);
  s.onRetry = () => reloadNow();
  if (kind === "off") setTimeout(() => toOldApp(true), OFF_REDIRECT_MS);
}

/** A piece of the page did not arrive (a lazy chunk, a bundle of pictures): the page starts over through /next/, once
 * in 30 s; a page that keeps failing shows the "down" screen with RETRY instead. */
export function lostPiece(e?: unknown): void {
  if (e) console.error(e);
  if (!reloadOnce()) fatal("boot");
}

/** Runs `job` until it succeeds; while it fails, the screen says why and offers to retry. Only "no connection" retries
 * by itself (every 5 s and when the phone is back online). */
export async function untilUp<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (first) {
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
        if (!fatalKind) show(s, kind, e);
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
