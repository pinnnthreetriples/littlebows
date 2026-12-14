// Boot: tokens → fonts → language → viewport → quality → the one Pixi app → pictures → data → the home scene.
// Everything after this is scene changes inside this page; nothing ever reloads it.
// The bot serves the page with a CSP without 'unsafe-eval' (webapp/static_files.py): Pixi then needs its no-eval
// shaders and uploads, which this module installs before any renderer exists.
import "pixi.js/unsafe-eval";
import { installCss, loadFonts } from "./design/css";
import { hex, role } from "./design/tokens";
import { boot as tgBoot, userLanguage } from "./core/telegram";
import { initViewport, setRtl } from "./core/viewport";
import { initialQuality, settings, startAdaptive } from "./core/quality";
import { app, createApp } from "./core/app";
import { atlasStats, setAtlasRes } from "./ui/pixi/atlas";
import { installProbe } from "./core/probe";
import { acquire, initAssets } from "./core/assets";
import { register, root } from "./core/nav";
import { isRtl, pickLang, setLang } from "./services/i18n";
import { load } from "./services/game";
import { untilUp } from "./ui/dom/down";
import { homeScene } from "./scenes/home";
import { profileScene } from "./screens/profile";
import { roomScene } from "./scenes/room";

async function main(): Promise<void> {
  installCss();
  tgBoot(hex(role.pageBg));
  const params = new URLSearchParams(location.search);
  await setLang(pickLang(params.get("lang") ?? userLanguage()));
  // the server is asked at once, while the pictures and fonts load
  const loaded = untilUp(load);
  initViewport();
  setRtl(isRtl());
  const q = initialQuality();
  // never finer than the screen: on a 1× screen pieces drawn at 2× were squeezed back down, and their letters smeared
  setAtlasRes(Math.min(settings().artRes, Math.ceil(devicePixelRatio || 1)));
  await Promise.all([loadFonts(), createApp(document.getElementById("app")!)]);
  if (import.meta.env.DEV) Object.assign(globalThis, { __PIXI_APP__: app, __atlas: atlasStats });
  await initAssets();
  await Promise.all([acquire("core", "app"), acquire("wheel", "app"), acquire("home", "home"), loaded]);
  register(homeScene());
  register(profileScene());
  register(roomScene());
  await root("home");
  startAdaptive(q);
  installProbe();
  document.documentElement.classList.add("ready");
  performance.mark("lb-ready");
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.message ?? e);
});
