// Boot: tokens → fonts → language → viewport → quality → the one Pixi app → pictures → data → the home scene.
// Everything after this is scene changes inside this page; only a lost piece of it (a chunk or pictures of a build the
// server no longer has, a drawing context that never comes back) starts it over, through /next/ (ui/dom/down.ts).
// The bot serves the page with a CSP without 'unsafe-eval' (webapp/static_files.py): Pixi then needs its no-eval
// shaders and uploads, which this module installs before any renderer exists.
import "pixi.js/unsafe-eval";
import { installCss, loadFonts } from "./design/css";
import { hex, role } from "./design/tokens";
import { boot as tgBoot, initData, ready as tgReady, tg, userLanguage } from "./core/telegram";
import { initViewport, setRtl } from "./core/viewport";
import { current, initialQuality, settings, startAdaptive } from "./core/quality";
import { app, createApp, onGpuGone } from "./core/app";
import { fetchSound } from "./core/sound";
import { panelOnlyFor } from "./core/telemetry";
import { untilIdle } from "./core/loop";
import { atlasStats, setAtlasRes } from "./ui/pixi/atlas";
import { acquire, initAssets, onBundleLost } from "./core/assets";
import { activeScene, go, lazy, navBusy, onSceneShown, register, root } from "./core/nav";
import { currentLang, isRtl, pickLang, setLang } from "./services/i18n";
import { DEMO, dev, setFatalHandler } from "./services/api";
import { initDataStale } from "./services/retry";
import { inPractice, isOwner, load, serverLang, wasOwner } from "./services/game";
import { openEditor, showCrown } from "./services/owner";
import { isSamplesPage, loadSamples, samplesPage } from "./services/samples";
import { reloadNow } from "./services/reload";
import { session } from "./services/session";
import { bootDone, bootNap, bootPaint, bootStep, fatal, lostPiece, setEditorDoor, startBroke, untilUp } from "./ui/dom/down";
import { foyerAt } from "./ui/pixi/backdrop";
import { homeScene } from "./scenes/home";
import { bringTile } from "./scenes/homeGames";
import { fetchTurbo } from "./games/wheel/turboPiece";
import { startReports } from "./services/errors";
import { gpuGone, ms, platform, sceneViewed, track, watchTaps } from "./services/events";

const BOT = import.meta.env.MODE === "bot";
/** Letters every language's first screen uses; Arabic's own face (Cairo) is fetched only when Arabic is shown. */
const LATIN_CYRILLIC = "АаЯяAaZz0123456789";

async function main(): Promise<void> {
  installCss();
  // a lazy piece of the page that the server no longer has (a deploy since the page opened): start over through /next/
  addEventListener("vite:preloadError", (e) => lostPiece((e as Event & { payload?: unknown }).payload));
  // the owner's switch turned off (404), or the sign-in gone (401): the game says so and stops
  setFatalHandler(fatal);
  tgBoot(hex(role.pageBg));
  bootStep("lang");
  await bootNap();
  const params = new URLSearchParams(location.search);
  // the previews are a page of their own: it needs neither the game's state nor the game to be open
  const samples = isSamplesPage() ? import("./screens/samples") : null;
  // The pictures are asked first, before the language, the fonts and the renderer: none of these needs another, and the
  // pictures are most of what the phone downloads. Their share of the loading light waits for the step "pics" (it only grows).
  const q = initialQuality();
  track("page_open", { platform: platform(), quality: q, tg_version: tg?.version ?? "" });
  // never finer than the screen: on a 1× screen pieces drawn at 2× were squeezed back down, and their letters smeared
  setAtlasRes(Math.min(settings().artRes, Math.ceil(devicePixelRatio || 1)));
  const bundles = samples ? ["core", "home"] : ["core", "wheel", "home"];
  const got: Record<string, number> = Object.fromEntries(bundles.map((b) => [b, 0]));
  let picsStep = false;
  const picsLight = () => picsStep && bootStep("pics", Object.values(got).reduce((a, x) => a + x, 0) / bundles.length);
  const listed = initAssets();
  const pictures = Promise.all(bundles.map((b) => listed.then(() => acquire(b, b === "home" ? "home" : "app", (p) => {
    got[b] = p;
    picsLight();
  }))));
  // a failure is reported where the start waits for them (below), not as an unhandled one before
  pictures.catch(() => undefined);
  await setLang(pickLang(params.get("lang") ?? userLanguage()));
  // Telegram's sign-in older than the server takes (24 h, e.g. a tab kept open): only the bot can give a new one
  if (!DEMO && !session() && initDataStale(initData(), Date.now())) return fatal("auth");
  // an empty wheel stops the start, but not the owner: the editor opens over it, and the game then starts again
  setEditorDoor({
    may: isOwner,
    open: async () => {
      await pictures;
      await openEditor();
      reloadNow();
    },
  });
  // the server is asked at once, while the pictures and fonts load
  const loaded = untilUp(samples ? loadSamples : load);
  // beside the start, which does not wait for it
  if (!samples) void Promise.all([listed, loaded]).then(() => bringTile(), () => undefined);
  bootStep("gl");
  await bootNap();
  initViewport();
  setRtl(isRtl());
  await Promise.all([loadFonts(isRtl() ? undefined : LATIN_CYRILLIC), createApp(document.getElementById("app")!)]);
  watchTaps(app);
  onSceneShown(sceneViewed);
  bootStep("pics");
  picsStep = true;
  picsLight();
  await bootNap();
  if (import.meta.env.DEV) Object.assign(globalThis, { __PIXI_APP__: app, __atlas: atlasStats });
  await Promise.all([pictures, loaded]);
  track("assets_ready", { ms: ms(), quality: q });
  await bootNap();
  bootStep("home");
  // the last of the light starts now and plays on while the home is built
  await bootPaint();
  // the player's language in the bot wins over Telegram's (an explicit ?lang still wins over both)
  const theirs = samples ? samplesPage().lang : serverLang();
  if (theirs && !params.has("lang") && pickLang(theirs) !== currentLang()) {
    await setLang(pickLang(theirs));
    setRtl(isRtl());
    if (isRtl()) await loadFonts();
  }
  if (samples) {
    register((await samples).samplesScene());
    await root("samples");
  } else {
    register(homeScene());
    // the other scenes are pieces of their own: fetched once the home rests (or when first opened, if sooner)
    const later = [
      lazy("profile", async () => (await import("./screens/profile")).profileScene()),
      lazy("staking", async () => (await import("./screens/staking")).stakingScene()),
      // (the room makes its night turbo with itself: the turbo's pictures come first)
      lazy("room", async () => (await Promise.all([import("./scenes/room"), acquire("turbo", "app")]))[0].roomScene()),
    ];
    later.forEach(register);
    await root("home");
    // once the home rests (its entrance over, no finger on it): what the home has not opened yet comes then
    void untilIdle().then(startReports);
    // (the home itself: a resting window of «Сапёр» over it is a rest too, and the room built under it stopped its picture for 0.6 s
    // on a slow phone, 2026-12-22)
    // (behind the turbo: the first press needs it, scenes/homeTurbo.ts `turboCame`)
    void fetchTurbo().catch(() => undefined).then(() => {
      // (the sound does not wait for the rest: who presses at once would spin in silence)
      void fetchSound().catch(() => undefined);
      return untilIdle(() => activeScene()?.id === "home" && !navBusy());
    }).then(() => {
      for (const s of later) void s.fetch().catch(() => undefined);
      // and the pieces the home opens, with what they are made of
      void import("./screens/atRest").then((m) => m.homeRests(), () => undefined);
    });
    // the demo opens the staking screen at once with ?open=staking, the profile with ?open=profile
    if (DEMO && dev("open") === "staking" && dev("stk") !== "off") void go("staking");
    if (dev("open") === "profile") void go("profile");
    if (inPractice()) void showCrown();
  }
  startAdaptive(q);
  panelOnlyFor(wasOwner);
  // from here a missing bundle or a lost drawing context starts the page over (once in 30 s)
  onBundleLost(lostPiece); // (a scene that can do without itself asks mildly: a second failure leaves the player on the home)
  onGpuGone(() => {
    gpuGone();
    lostPiece();
  });
  // the hooks of the checks: in the bot's build only for its own tests (they set the flag before the page loads)
  if (!BOT || (globalThis as { __lbProbe?: unknown }).__lbProbe === true) (await import("./core/probePage")).installProbe();
  document.documentElement.classList.add("ready");
  // the loading screen (it took over from Telegram's one as the page opened) fades onto the same scene
  bootDone(samples ? undefined : foyerAt());
  tgReady();
  performance.mark("lb-ready");
  if (!samples) track("game_ready", { load_ms: ms(), quality: current(), platform: platform() });
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.message ?? e);
  startBroke(e);
});
