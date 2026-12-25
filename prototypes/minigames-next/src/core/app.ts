// The one Pixi Application of the page, its lifecycle (background/foreground, Telegram activated/deactivated,
// WebGL context loss) and its resolution, which follows the quality level and never exceeds 2.
import "pixi.js/prepare";
import { Application, Container } from "pixi.js";
import { budget, palette, quality as Q, role } from "../design/tokens";
import { setContextLost, sleep, startLoop, wake } from "./loop";
import { current as currentQuality, onQuality } from "./quality";
import { countContextLoss, installTelemetry, setQualityInfo } from "./telemetry";
import { on as tgOn } from "./telegram";
import { layout, onLayout } from "./viewport";

export let app: Application;
/** Layers of the stage, bottom to top. Scenes draw into `scene`, effects that fly over everything into `flight`. */
export const layers = { scene: new Container({ label: "scene" }), fx: new Container({ label: "fx" }), flight: new Container({ label: "flight" }) };

const resolutionFor = () => Math.min(devicePixelRatio || 1, Q[currentQuality()].resolution, budget.maxResolution);
/** The sharpest the screen is drawn in this session (the start level: the adaptive step never goes above it). Text is
 *  drawn at this many device pixels per CSS px, so it is never scaled up and never squeezed down from a bigger size. */
export let textRes = 1;
/** What happens when the drawing context is gone for good (main.ts: the page starts over). */
let onContextGone: (() => void) | null = null;
export const onGpuGone = (fn: () => void): void => void (onContextGone = fn);

export async function createApp(host: HTMLElement): Promise<Application> {
  app = new Application();
  textRes = resolutionFor();
  const l = layout();
  await app.init({
    // never the canvas renderer Pixi 8.23 falls back to: it has no meshes (ribbons, the portal) and threw on every frame
    // where WebGL was refused; without WebGL the start fails and says so, with its «Повторить»
    preference: ["webgl", "webgpu"],
    autoStart: false,
    sharedTicker: false,
    antialias: false,
    autoDensity: true,
    resolution: resolutionFor(),
    width: l.width,
    height: l.height,
    background: palette[role.pageBg],
    backgroundAlpha: 1,
    hello: false,
    // globalMove: the deck card, the wheel grab and the profile scroll follow the finger by globalpointermove
    eventFeatures: { move: true, globalMove: true, click: true, wheel: false },
  });
  app.canvas.id = "stage";
  host.appendChild(app.canvas);
  app.stage.addChild(layers.scene, layers.fx, layers.flight);
  layers.fx.eventMode = "none";
  layers.flight.eventMode = "none";
  // passive: a static stage would make every picture under it catch taps and hide the real buttons
  app.stage.eventMode = "passive";
  installTelemetry(app);
  setQualityInfo(currentQuality(), resolutionFor());
  startLoop(app);

  onLayout((nl) => app.renderer.resize(nl.width, nl.height, resolutionFor()));
  // Telegram grows the window to the whole screen while the renderer starts: nobody told the picture then, and it stayed cut off
  // over an empty strip (owner's picture 2026-12-25)
  if (layout() !== l) app.renderer.resize(layout().width, layout().height, resolutionFor());
  onQuality((q) => {
    app.renderer.resize(layout().width, layout().height, resolutionFor());
    setQualityInfo(q, resolutionFor());
  });

  // the background: no frames at all (the only pause the owner accepts)
  const vis = () => (document.hidden ? sleep() : wake());
  document.addEventListener("visibilitychange", vis);
  tgOn("deactivated", sleep);
  tgOn("activated", wake);
  // a lost drawing context the browser does not give back within 3 s of the page being in view: the game would stay
  // frozen, so the page starts over (once in 30 s; then the "down" screen)
  let lost = false;
  let giveUp = 0;
  const watchLost = (): void => {
    clearTimeout(giveUp);
    if (lost && !document.hidden) giveUp = window.setTimeout(() => lost && !document.hidden && onContextGone?.(), 3000);
  };
  document.addEventListener("visibilitychange", watchLost);
  app.canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    countContextLoss();
    setContextLost(true);
    lost = true;
    watchLost();
  });
  app.canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    clearTimeout(giveUp);
    setContextLost(false);
    dispatchEvent(new Event("lb:contextrestored"));
  });
  return app;
}
