// The effects lab (fx.html, SPEC §2.8): the win show at any level and for any prize, with knobs for the amount,
// how many coins, the speed, a scrubber to rewind and look at any moment, and presets saved in this browser.
// It runs the real WinWindow from the game, so what is tuned here is what the player sees.
import { Container } from "pixi.js";
import { installCss, loadFonts } from "../design/css";
import type { Prize, PrizeKind } from "../design/catalog";
import { initViewport, layout, onLayout, setRtl } from "../core/viewport";
import { initialQuality, setQuality } from "../core/quality";
import { createApp, layers } from "../core/app";
import { onFrame } from "../core/loop";
import { acquire, initAssets } from "../core/assets";
import { isRtl, pickLang, setLang } from "../services/i18n";
import { WinWindow } from "../games/wheel/win";
import { plugStars } from "../games/wheel/rigs";
import { starRigs } from "../games/wheel/starRigs";
import { Backdrop } from "../ui/pixi/backdrop";
import { setParticleBoost } from "../fx/particles";
import type { Quality } from "../design/tokens";

interface Preset { kind: PrizeKind; rarity: 0 | 1 | 2 | 3; n: number; coins: number; speed: number }
const KEY = "fx-lab-presets";
const params = new URLSearchParams(location.search);
let P: Preset = { kind: "video", rarity: 3, n: 10, coins: 1, speed: 1 };
let win: WinWindow | null = null;
let scrubbing = false;
const stage = new Container({ label: "fxStage" });
let fit = { x: 0, y: 0, s: 1 };
let placeNow = (): void => {};

function prize(): Prize {
  const r = P.kind === "empty" ? 0 : P.rarity;
  return { kind: P.kind, n: P.n, rarity: r, priceCents: P.kind === "video" ? 990 + P.n * 300 : undefined };
}

function play(): void {
  win?.dispose();
  setParticleBoost(P.coins);
  const l = layout();
  win = new WinWindow({ prize: prize(), total: P.n + 2, againPrice: 25 }, l.width, l.height, { x: 195, y: 300, s: 0.5 });
  stage.addChild(win.dark, win.root);
  win.timeline.timeScale(P.speed);
  void win.result.then(() => setTimeout(play, 600));
}

function panel(): void {
  const ui = document.getElementById("ui")!;
  ui.innerHTML = "";
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;left:0;right:0;bottom:0;padding:8px 10px calc(8px + env(safe-area-inset-bottom));background:rgb(var(--rgb-ink6) / .88);color:var(--c-white);font:600 12px var(--ff-text);display:grid;gap:6px;z-index:5";
  const line = () => {
    const r = document.createElement("div");
    r.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;align-items:center";
    d.appendChild(r);
    return r;
  };
  const btn = (r: HTMLElement, text: string, on: boolean, go: () => void) => {
    const e = document.createElement("button");
    e.textContent = text;
    e.style.cssText = `min-height:32px;padding:0 10px;border-radius:16px;border:1px solid var(--c-gold5);background:${on ? "var(--c-gold5)" : "transparent"};color:${on ? "var(--c-ink6)" : "var(--c-white)"};font:inherit;cursor:pointer`;
    e.onclick = go;
    r.appendChild(e);
  };
  const slider = (r: HTMLElement, name: string, min: number, max: number, step: number, v: number, go: (v: number) => void) => {
    const w = document.createElement("label");
    w.style.cssText = "display:flex;align-items:center;gap:6px;flex:1 1 150px";
    const out = document.createElement("span");
    out.textContent = `${name} ${v}`;
    out.style.minWidth = "84px";
    const i = document.createElement("input");
    Object.assign(i, { type: "range", min, max, step, value: String(v) });
    i.style.flex = "1";
    i.oninput = () => {
      out.textContent = `${name} ${i.value}`;
      go(Number(i.value));
    };
    w.append(out, i);
    r.appendChild(w);
    return i;
  };
  const set = (p: Partial<Preset>) => {
    P = { ...P, ...p };
    panel();
    placeNow();
    play();
  };
  const levels: [string, PrizeKind | null, 0 | 1 | 2 | 3][] = [["мимо", "empty", 0], ["редкий", null, 1], ["эпик", null, 2], ["легенда", null, 3]];
  const r1 = line();
  for (const [name, k, r] of levels) btn(r1, name, k === "empty" ? P.kind === "empty" : P.kind !== "empty" && P.rarity === r, () => set(k ? { kind: k } : { rarity: r, kind: P.kind === "empty" ? "video" : P.kind }));
  const r2 = line();
  for (const [name, k] of [["видео", "video"], ["попытки", "ticket"], ["звёзды", "stars"], ["скидка", "discount"]] as const) btn(r2, name, P.kind === k, () => set({ kind: k }));
  const r3 = line();
  slider(r3, "сумма", 1, 100, 1, P.n, (v) => { P.n = v; });
  slider(r3, "монеты ×", 0.25, 3, 0.25, P.coins, (v) => { P.coins = v; });
  slider(r3, "скорость ×", 0.25, 2, 0.25, P.speed, (v) => { P.speed = v; win?.timeline.timeScale(v); });
  const r4 = line();
  const scrub = slider(r4, "момент", 0, 1, 0.005, 0, (v) => {
    if (!win) return;
    scrubbing = true;
    win.timeline.pause().progress(v);
  });
  scrub.onchange = () => { scrubbing = false; };
  btn(r4, "▶ дальше", false, () => { scrubbing = false; win?.timeline.play(); });
  btn(r4, "⟲ заново", false, () => set({}));
  const r5 = line();
  const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Preset[];
  btn(r5, "сохранить пресет", false, () => {
    localStorage.setItem(KEY, JSON.stringify([...saved, P].slice(-6)));
    panel();
  });
  saved.forEach((s, i) => btn(r5, `#${i + 1} ${s.kind} ${s.rarity} ×${s.n}`, false, () => set(s)));
  onFrame(() => {
    if (win && !scrubbing) scrub.value = String(win.timeline.progress());
  });
  ui.appendChild(d);
}

async function main(): Promise<void> {
  installCss();
  await setLang(pickLang(params.get("lang") ?? "ru"));
  initViewport();
  setRtl(isRtl());
  const q = (params.get("q") as Quality) ?? initialQuality();
  await Promise.all([loadFonts(), createApp(document.getElementById("app")!)]);
  setQuality(q);
  await initAssets();
  await Promise.all([acquire("core", "fx"), acquire("wheel", "fx"), acquire("turbo", "fx"), acquire("home", "fx"), acquire("win", "fx"), acquire("night", "fx")]);
  plugStars(starRigs);
  const bd = new Backdrop();
  layers.scene.addChild(bd, stage);
  const place = () => {
    const l = layout();
    // the same 390 × 700 stage the game fits into its safe area, kept above the knobs
    const knobs = (document.querySelector("#ui > div") as HTMLElement | null)?.offsetHeight ?? 260;
    const availH = l.height - knobs;
    const s = Math.min(l.width / 390, availH / 700);
    fit = { x: (l.width - 390 * s) / 2, y: (availH - 700 * s) / 2, s };
    stage.position.set(fit.x, fit.y);
    stage.scale.set(s);
    bd.resize(l.width, l.height, l.width / 2, l.height / 2);
  };
  placeNow = place;
  onLayout(place);
  place();
  onFrame((dt, now) => {
    bd.update(now / 1000);
    win?.update(dt * (scrubbing ? 0 : P.speed), now);
  });
  panel();
  place();
  play();
  document.documentElement.classList.add("ready");
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.message ?? e);
});
