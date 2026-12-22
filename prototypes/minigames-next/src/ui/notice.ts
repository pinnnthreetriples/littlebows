// A short message over any screen: the plate (ui/pixi/plateLine.ts) drops in under the top bar, stands and goes by itself. One at a
// time, over the sheets, taps go through it. It lives `noticeLook.life` seconds by the wall clock (a timer, not GSAP: a slow page
// whose frames GSAP stretches kept it over the tiles for more than 10 s).
import gsap from "gsap";
import { Container } from "pixi.js";
import { app } from "../core/app";
import { keepDrawn, onFrame } from "../core/loop";
import { overDom } from "../core/overDom";
import { probeHook } from "../core/probe";
import { layout } from "../core/viewport";
import { noticeLook as N } from "../design/parts/notice";
import { shellLook } from "../design/parts/shell";
import { ease, z } from "../design/tokens";
import { ApiError, isRetryable, wording } from "../services/api";
import { PlateLine, type NoticeKind, type NoticeText } from "./pixi/plateLine";

const host = new Container({ label: "notices" });
host.eventMode = "none";
let close: (() => void) | null = null;
let shown: PlateLine | null = null;

/** the widest a plate may be on this screen */
export const noticeRoom = (): number => Math.min(N.plate.maxW, layout().width - N.plate.side * 2);

/** `avoid`: a box on the screen (the tapped tile) it stands off */
export function notice(kind: NoticeKind, text: NoticeText, avoid?: { y: number; height: number }): void {
  close?.();
  const l = layout(), p = new PlateLine(kind, text, noticeRoom()), half = p.h / 2;
  let y = l.safe.top + N.top + half;
  if (avoid) y = avoid.y - N.gap - p.h > N.minTop ? avoid.y - N.gap - half : avoid.y + avoid.height + N.gap + half;
  p.position.set(Math.round(l.width / 2), Math.round(y));
  host.addChild(p);
  app.stage.addChild(host); // over a sheet opened since
  shown = p;
  aloud(typeof text === "string" ? text : `${text.before} ${text.stars} ★ ${text.after}`);
  probeHook("notice", () => {
    if (!shown) return null;
    const b = shown.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });
  const stops = [overDom(z.toast, false), keepDrawn(), onFrame((_dt, now) => p.tick(now / 1000))];
  const I = N.in, O = N.out, rest = p.y, tl = gsap.timeline();
  tl.fromTo(p, { alpha: 0 }, { alpha: 1, duration: I.alpha }, 0);
  tl.fromTo(p, { y: rest + I.y }, { y: rest, duration: I.duration, ease: ease.pop }, 0);
  tl.fromTo(p.scale, { x: I.k, y: I.k }, { ...N.rest, duration: I.duration, ease: ease.pop }, 0);
  p.enter(tl, I.at);
  const end = (): void => {
    clearTimeout(timer);
    tl.kill();
    for (const s of stops) s();
    p.destroy({ children: true });
    shown = close = null;
    aloud("");
  };
  close = end;
  const timer = window.setTimeout(() => {
    tl.kill();
    const out = { duration: O.duration, ease: ease.in };
    gsap.to(p.scale, { x: O.k, y: O.k, ...out });
    gsap.to(p, { alpha: 0, y: rest + O.y, ...out, onComplete: end });
  }, (N.life - O.duration) * 1000);
}

/** What went wrong, in the server's own words or as «no connection». */
export function noticeError(e: unknown): void {
  notice(e instanceof ApiError && e.said && !isRetryable(e) ? "alert" : "net", wording(e));
}

let voice: HTMLElement | null = null;
/** the same words for a screen reader (the canvas has none): never seen */
function aloud(text: string): void {
  if (!voice) {
    voice = document.createElement("div");
    voice.setAttribute("role", "status");
    const S = shellLook.css;
    voice.style.cssText = `position:fixed;width:${S.hideBox}px;height:${S.hideBox}px;overflow:hidden;clip-path:inset(${S.hideClip})`;
    document.getElementById("ui")!.appendChild(voice);
  }
  voice.textContent = text;
}
