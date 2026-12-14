// The design lab (lab.html): every token and every component of the games in one place, live, in any language,
// quality and width. A change in design/ shows up here first. It uses the same boot as the game (one Pixi app).
// Top bar: language (ru/en/de/ar — Arabic flips to right-to-left), quality, column width, "tokens" panel.
import gsap from "gsap";
import { Container, Graphics, Rectangle, Sprite } from "pixi.js";
import { installCss, loadFonts } from "../design/css";
import { cta, ease, grid, palette, quality as QT, space, time, touch, type, type ColorName, type Quality, type TypeRole } from "../design/tokens";
import { lamp } from "../screens/sheets/parts";
import { sticker as STICKERS, ribbonTone, sectorArt, iconOf, prizeOf, type RibbonTone, type StickerName } from "../design/catalog";
import { toggleCatalogue } from "./catalogue";
import { initViewport, setRtl, layout, onLayout } from "../core/viewport";
import { initialQuality, setQuality, current as currentQuality } from "../core/quality";
import { app, createApp, layers } from "../core/app";
import { onFrame } from "../core/loop";
import { acquire, initAssets } from "../core/assets";
import { isRtl, pickLang, setLang, t as tr, currentLang, num } from "../services/i18n";
import { Sticker } from "../ui/pixi/sticker";
import { capsule, jelly, panel, Sheen } from "../ui/pixi/frames";
import { LampButton } from "../ui/pixi/lampButton";
import { TurboButton } from "../games/wheel/turboButton";
import { TapFx } from "../games/wheel/tapFx";
import { turboLook } from "../design/parts/turbo";
import { homeLook } from "../design/parts/home";
import { Ribbon } from "../ui/pixi/ribbon";
import { label, pic, pressable } from "../ui/pixi/kit";
import { shine, live, glint } from "../ui/pixi/letters";
import { Backdrop } from "../ui/pixi/backdrop";
import { Emitter, sparks, confetti, firework, cannon, salvo } from "../fx/particles";
import { repaint } from "../fx/textures";
import { PortalDoor } from "../fx/portal";
import { Tunnel } from "../fx/tunnel";
import { portalLook } from "../design/parts/portal";
import { Bubble } from "../ui/pixi/bubble";
import { SpinDome } from "../games/wheel/dome";
import { Scenery } from "../games/chest/scenery";
import { VideoCard } from "../games/chest/card";
import { WheelView } from "../games/wheel/view";
import { ValueChip } from "../ui/pixi/chip";

const params = new URLSearchParams(location.search);
const W = Math.max(320, Math.min(560, Number(params.get("w")) || 390));

function bar(): void {
  const ui = document.getElementById("ui")!;
  const b = document.createElement("div");
  b.style.cssText = "position:fixed;left:0;right:0;top:0;display:flex;flex-wrap:wrap;gap:6px;padding:8px;background:rgb(var(--rgb-ink6) / .85);font:600 12px var(--ff-text);color:var(--c-white);z-index:5";
  const btn = (text: string, on: boolean, go: () => void) => {
    const e = document.createElement("button");
    e.textContent = text;
    e.style.cssText = `min-height:32px;padding:0 10px;border-radius:16px;border:1px solid var(--c-gold5);background:${on ? "var(--c-gold5)" : "transparent"};color:${on ? "var(--c-ink6)" : "var(--c-white)"};font:inherit;cursor:pointer`;
    e.onclick = go;
    b.appendChild(e);
  };
  const go = (k: string, v: string) => {
    params.set(k, v);
    location.search = params.toString();
  };
  for (const l of ["ru", "en", "de", "ar"] as const) btn(l, currentLang() === l, () => go("lang", l));
  for (const q of Object.keys(QT) as Quality[]) btn(q, currentQuality() === q, () => { setQuality(q); bar.refresh(); });
  for (const w of [320, 360, 390, 430]) btn(`${w}`, W === w, () => go("w", String(w)));
  btn("tokens", false, () => tokens.toggle());
  btn("всё + движение", false, () => toggleCatalogue());
  ui.appendChild(b);
  bar.refresh = () => { ui.removeChild(b); bar(); };
}
bar.refresh = () => {};

const tokens = {
  el: null as HTMLElement | null,
  toggle() {
    if (this.el) {
      this.el.remove();
      this.el = null;
      return;
    }
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:52px 8px 8px 8px;overflow:auto;padding:12px;border-radius:16px;background:var(--c-white);color:var(--c-ink6);font:500 13px var(--ff-text);z-index:6";
    const sw = Object.keys(palette).map((k) => `<div style="display:inline-flex;flex-direction:column;align-items:center;width:64px;margin:4px"><div style="width:44px;height:44px;border-radius:12px;background:var(--c-${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())});box-shadow:0 1px 3px #0004"></div><span style="font-size:11px">${k}</span></div>`).join("");
    const ty = (Object.keys(type) as TypeRole[]).map((k) => {
      const r = type[k];
      return `<div style="font-family:var(--ff-${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())});font-size:${r.size}px;line-height:${r.line}px;font-weight:${r.weight}">${k} · ${r.size}/${r.line} · ${tr("home.wheel")}</div>`;
    }).join("");
    const sp = Object.entries(space).map(([k, v]) => `<div style="display:flex;align-items:center;gap:8px"><span style="width:40px">${k}</span><div style="height:12px;width:${v}px;background:var(--c-violet9)"></div><span>${v}px</span></div>`).join("");
    const ti = Object.entries(time).map(([k, v]) => `<div>${k}: ${Math.round(v * 1000)} ms</div>`).join("");
    const ea = Object.entries(ease).map(([k, v]) => `<div>${k}: ${v}</div>`).join("");
    d.innerHTML = `<h3>Цвета</h3>${sw}<h3>Текст</h3>${ty}<h3>Отступы (шаг сетки ${grid.step}, поля ${grid.margin}, промежуток ${grid.gutter}, касание ≥ ${touch.min})</h3>${sp}<h3>Время</h3>${ti}<h3>Плавность</h3>${ea}`;
    document.getElementById("ui")!.appendChild(d);
    this.el = d;
  },
};

/** One section of the board: a caption, then the things flowing left to right, wrapping inside the column. */
function row(board: Container, y: number, caption: string, items: Container[], gap = 16, _h = 0): number {
  const cap = label(caption, "caption", "gold3", { wrap: W - 32 });
  cap.position.set(16, y + 12);
  board.addChild(cap);
  let x = 16, top = y + 30, lineH = 0;
  for (const it of items) {
    const b = it.getLocalBounds();
    if (x > 16 && x + b.width > W - 16) {
      x = 16;
      top += lineH + gap;
      lineH = 0;
    }
    it.position.set(x - b.minX, top - b.minY);
    board.addChild(it);
    x += b.width + gap;
    lineH = Math.max(lineH, b.height);
  }
  return top + lineH + 8;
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
  await Promise.all([acquire("core", "lab"), acquire("wheel", "lab"), acquire("home", "lab"), acquire("win", "lab"), acquire("portal", "lab"), acquire("chest", "lab"), acquire("room", "lab"), acquire("night", "lab")]);
  bar();

  const scene = new Container({ label: "lab" });
  layers.scene.addChild(scene);
  const bd = new Backdrop();
  scene.addChild(bd);
  const board = new Container({ label: "board" });
  scene.addChild(board);
  const anims: ((t: number) => void)[] = [];
  const sheens: Sheen[] = [];

  let y = 96;
  // stickers: every style, with letters and the glow twin
  const styles = Object.keys(STICKERS) as StickerName[];
  const st = styles.map((s) => {
    const k = new Sticker({ text: s === "num" ? "10" : tr("home.wheel").split(" ")[0], style: s, tone: { size: Math.min(28, STICKERS[s].size) }, letters: true, hot: true });
    shine(k, { delay: 1, rest: 3 });
    return k;
  });
  y = row(board, y, "Sticker · " + styles.join(" · "), st, 14, 56);
  const lv = new Sticker({ text: tr("wheel.turbo"), style: "gold", tone: { size: 30 }, letters: true, hot: true });
  live(lv);
  const gl = new Sticker({ text: tr("win.jackpot"), style: "price", tone: { size: 26 }, letters: true, hot: true });
  anims.push((t) => { if (t % 3 < 0.02) glint(gl); });
  y = row(board, y, "Буквы: live · glint", [lv, gl], 24, 56);

  // frames
  const cap = capsule(160, 40);
  const pn = panel(160, 90);
  const jg = jelly(120, 36, "green"), jo = jelly(120, 36, "gold"), jp = jelly(120, 36, "pink");
  for (const f of [cap, pn]) {
    const s = new Sheen(160, f === cap ? 40 : 90, 4, 0.5);
    f.addChild(s);
    sheens.push(s);
  }
  y = row(board, y, "Рамки: capsule · panel · jelly green/gold/pink", [cap, pn, jg, jo, jp], 12, 100);

  // buttons and their states
  const b1 = new LampButton(tr("win.open"), Math.min(260, W - 40), { onTap: () => fx(b1) });
  const b2 = new LampButton(tr("win.again"), Math.min(260, W - 40), { violet: true, onTap: () => fx(b2) });
  const b3 = new LampButton(tr("win.open"), Math.min(260, W - 40));
  b3.alpha = 0.5; // disabled look
  y = row(board, y, "Кнопки: обычная · фиолетовая · выключена (жми — искры)", [b1, b2, b3], 12, 210);
  anims.push((t) => { b1.update(t); b2.update(t); b3.update(t); });
  // the three standard sizes every sheet takes its button from (tokens.ts → cta)
  const sizes = (Object.keys(cta) as (keyof typeof cta)[]).map((k, i) => lamp(tr("win.open"), Math.min(cta[k].w, W - 40), { ...cta[k], violet: i === 2 }));
  y = row(board, y, "Кнопки по размерам: " + Object.keys(cta).join(" · "), sizes, 12, 100);
  anims.push((t) => sizes.forEach((b) => b.update(t)));
  // the hub's «КРУТИТЬ» in the game (homeLook.domeAnim): the gold sun and the beaded ring round the green glass, gloss
  const domeBox = new Container({ label: "dome" }), dome = new SpinDome(() => {});
  dome.position.set(homeLook.domeAnim.sun.size / 2, homeLook.domeAnim.sun.size / 2);
  domeBox.addChild(dome);
  y = row(board, y, "Кнопка «КРУТИТЬ» на ступице: солнце, кольцо, стекло с бликом", [domeBox], 12, 170);
  anims.push((t) => dome.update(t));

  // the turbo button (carnival salute, kind "turbo" of LampButton) in every state: the charge at each stage, the
  // turbo's clock, its last share blinking, the cool-down (sinks away, comes back); press one — a tap / the turbo
  const tw = Math.min(260, (W - 32) / turboLook.button.glow.w);
  const states = [
    { k: "wheel.press", energy: 0.2, stage: 0, turbo: false, left: () => 1 },
    { k: "wheel.more", energy: 0.5, stage: 1, turbo: false, left: () => 1 },
    { k: "wheel.go", energy: 0.9, stage: 2, turbo: false, left: () => 1 },
    { k: "wheel.turbo", energy: 1, stage: 2, turbo: true, left: (t: number) => 1 - ((t / 2.6) % 1) },
    { k: "wheel.turbo", energy: 1, stage: 2, turbo: true, left: (t: number) => 0.1 + 0.18 * (1 - ((t / 1.3) % 1)) },
    { k: "wheel.turbo", energy: 1, stage: 2, turbo: true, left: () => 0.1 },
  ] as const;
  const tbs = states.map((st) => {
    const b = new TurboButton(tr(st.k), tw, turboLook.meter.word.tone);
    pressable(b, () => (st.turbo ? b.fire() : b.tap()), { scale: 1 });
    // as in the game: the first tap takes the medallion away (the charging look: the empty glass dark)
    b.tap();
    return b;
  });
  y = row(board, y, "Турбо-кнопка: ЖМИ! · ЕЩЁ! · ДАВАЙ! · ТУРБО! · мигание в конце · уход (жми — тап / включение)", tbs, 12, 130);
  // the last one goes away and comes back every 2.6 s
  const leave = () => tbs[5].cool(() => gsap.delayedCall(1, () => { tbs[5].reset(); tbs[5].tap(); gsap.delayedCall(1, leave); }));
  gsap.delayedCall(1, leave);
  anims.push((t) => tbs.forEach((b, i) => b.update(t, 16, { energy: states[i].energy, stage: states[i].stage, turbo: states[i].turbo, turboLeft: states[i].left(t) })));
  // the night turbo of the secret room (turboLook.night): the same button with sapphire glass, a turquoise charge and
  // the night's word; the plaque with ТУРБО! and a cannon, their red lacquer repainted (fx/textures.ts `repaint`)
  const nightRest = new TurboButton(tr("wheel.press"), tw, turboLook.meter.word.tone, true);
  nightRest.reset();
  const nbs = states.slice(0, 4).map((st) => {
    const b = new TurboButton(tr(st.k), tw, turboLook.meter.word.tone, true);
    pressable(b, () => (st.turbo ? b.fire() : b.tap()), { scale: 1 });
    b.tap();
    return b;
  });
  y = row(board, y, "Ночное турбо комнаты: покой · ЖМИ! · ЕЩЁ! · ДАВАЙ! · ТУРБО!", [nightRest, ...nbs], 12, 130);
  anims.push((t) => {
    nightRest.update(t, 16, { energy: 0, stage: 0, turbo: false, turboLeft: 1 });
    nbs.forEach((b, i) => b.update(t, 16, { energy: states[i].energy, stage: states[i].stage, turbo: states[i].turbo, turboLeft: states[i].left(t) }));
  });
  const NW = turboLook.salute.word, plaque = new Container({ label: "nightPlaque" });
  const plate = new Sprite(repaint(NW.plate.art));
  plate.anchor.set(0.5);
  plate.scale.set(NW.plate.w / plate.texture.width);
  const nword = new Sticker({ text: tr("wheel.turbo"), style: turboLook.night.word, tone: { size: NW.text.size, sw: NW.text.sw, depth: NW.text.depth }, fit: NW.text.fit, letters: true, hot: true });
  plaque.addChild(plate, nword);
  const ncan = new Sprite(repaint(turboLook.salute.cannon.art));
  ncan.anchor.set(0.5);
  ncan.scale.set(turboLook.salute.cannon.w / ncan.texture.width);
  pressable(ncan, () => {
    const b = ncan.getBounds();
    cannon(front, b.x + b.width / 2, b.y, turboLook.salute.cannon.angle, turboLook.salute.cannon.again.n, 1, turboLook.night.ribbons.map((c) => palette[c]));
  }, { scale: 1 });
  y = row(board, y, "Ночное турбо: плашка «ТУРБО!» и пушка с ночными лентами (жми по пушке)", [plaque, ncan], 24, 130);
  // the taps' energy orbs: tap the strip — an orb flies from the finger into the charge, the button gulps; the screen
  // edges glow by stage (each landing moves the stage up)
  const taps = new TapFx();
  const tapBtn = new TurboButton(tr("wheel.press"), tw, turboLook.meter.word.tone);
  tapBtn.reset();
  const pad = new Graphics().rect(0, 0, W - 32, 90).fill({ color: palette.violet14, alpha: 0.35 });
  let tapN = 0;
  pressable(pad, () => {
    const p = app.renderer.events.pointer.global;
    taps.tap({ x: p.x, y: p.y }, tapBtn.frontAt(), Math.min(2, Math.floor(tapN / 6)), () => {
      tapBtn.gulp();
      if (++tapN % 6 === 0 && tapN <= 12) taps.stageUp();
    });
    tapBtn.tap();
  }, { scale: 1 });
  y = row(board, y, "Тапы: шар энергии в заряд, края экрана по стадии (жми по полосе)", [pad, tapBtn], 12, 130);
  scene.addChild(taps.edgeView, taps.view);
  anims.push((t) => {
    const l = layout(), e = Math.min(1, (tapN % 18) / 18);
    tapBtn.update(t, 16, { energy: e, stage: Math.min(2, Math.floor(tapN / 6) % 3), turbo: false, turboLeft: 1 });
    taps.update(t, l.width, l.height, Math.min(2, Math.floor(tapN / 6) % 3), false, tapN % 18 > 0);
  });
  // the salute's particles: a cannon from each side and three fireworks
  const sal = pic("tb_cannon", 64);
  pressable(sal, () => {
    const b = sal.getBounds();
    cannon(front, b.x, b.y + b.height, -1.05, 40);
    cannon(front, W - b.x, b.y + b.height, -Math.PI + 1.05, 40);
    [palette.crimson1, palette.teal1, palette.lilac1].forEach((c, i) => salvo(back, W * (0.25 + i * 0.25), b.y - 120, 26, c));
  });
  y = row(board, y, "Салют: пушки конфетти и фейерверки (жми)", [sal, pic("tb_plate", 150), pic("tb_wing", 70), pic("tb_medal", 56), pic("tb_bolt", 44), pic("fx_streak", 80)], 12, 110);

  // ribbons: every tone
  const tones = Object.keys(ribbonTone) as RibbonTone[];
  const rbs = tones.map((tn) => {
    const r = new Ribbon(tn === "empty" ? tr("win.missTitle") : tr("home.wheel"), tn);
    r.scale.set(Math.min(1, (W - 32) / 380));
    r.update(0);
    anims.push((t) => r.update(t));
    return r;
  });
  for (const r of rbs) y = row(board, y, "Лента · " + r.tone, [r], 0, 120);

  // labels in every role
  const roles = (Object.keys(type) as TypeRole[]).filter((r) => type[r].size <= 32);
  y = row(board, y, "Текст по ролям", roles.map((r) => label(`${r} ${tr("home.offerSub")}`, r, "white" as ColorName)), 8, roles.length * 24 + 40);

  // pictures
  const pics = (["rd_green", "bt_on", "bt_next", "bt_back", "cx_base", "tk_body", "ch_box", "pt_tag", "ic_video", "fx_star"] as const).map((n) => {
    const p = pic(n, 56);
    pressable(p, () => fx(p));
    return p;
  });
  y = row(board, y, "Картинки (жми — конфетти)", pics, 12, 80);
  // the wallet chip grows with its number (ui/pixi/chip.ts): a short number keeps the design width
  const chips = ["15", num(2000), num(999999), num(123456789)].map((v) => {
    const c = new ValueChip({ h: 48, minW: 96, numL: 40, tone: { size: 19, sw: 3.5, depth: 3 } });
    c.text = v;
    const st = pic("rb_star", 34);
    st.position.set(22, 24);
    c.addChild(st);
    return c;
  });
  y = row(board, y, "Кошелёк: капсула растёт с числом (до 150, дальше число мельче)", chips, 10, 70);
  // every prize look the catalogue gives (list icon per prize), and the sector glasses
  const prizes = [{ videos: 1 }, { videos: 5 }, { videos: 10 }, { tries: 1 }, { tries: 3 }, { discount: 20 }, { discount: 50 }, { stars: 5 }, { stars: 100 }, {}].map(prizeOf);
  y = row(board, y, "Призы: " + prizes.map((p) => `${p.kind} ${p.n}`).join(" · "), prizes.map((p) => pic(iconOf(p), 44)), 10, 60);
  y = row(board, y, "Стёкла секторов", sectorArt.map((n) => pic(n, 64)), 10, 80);

  // the door of the way into the secret room (fx/portal.ts): its leaves swing open and shut on their hinges
  const portal = new PortalDoor();
  const pk = (W - 32) / 2 / portalLook.door.frame.w;
  portal.scale.set(pk);
  const pBox = new Container();
  pBox.addChild(portal);
  portal.position.set(portalLook.door.lock.x * pk, portalLook.door.lock.y * pk);
  anims.push((t) => {
    portal.open[0] = portal.open[1] = 0.5 - 0.5 * Math.cos(t);
    portal.shape();
  });
  const pParts = (["dr2_lock_ring", "dr2_lock_star", "dr2_key_bow", "dr2_bolt", "dr2_ruby_lit", "pt_burst", "pt_flare", "pt_nebula", "pt_streak", "pt_mist", "pt_shaft"] as const).map((n) => pic(n, 56));
  y = row(board, y, "Дверь в комнату · её части", [pBox, ...pParts], 12, 260);
  // the tunnel of the trip (fx/tunnel.ts): cold on the way in, warm on the way back, as fast as in the flight; built
  // for a phone's screen and shown smaller
  const phone = { w: 390, h: 844 }, tK = (W - 48) / 2 / phone.w, tH = phone.h * tK;
  const tunnels = [false, true].map((warm) => {
    const t = new Tunnel(phone.w, phone.h, warm, false);
    t.visible = true;
    t.speed = portalLook.tunnel.speed.cruise;
    t.swirl = portalLook.enter.fly.swirl;
    t.at(phone.w / 2, phone.h / 2);
    const clip = new Graphics().roundRect(0, 0, phone.w, phone.h, 28).fill({ color: 0xffffff });
    const inner = new Container();
    inner.addChild(t, clip);
    t.mask = clip;
    inner.scale.set(tK);
    // its bounds are the small screen (the tunnel's deep colour reaches past it, under the clip)
    const box = new Container({ boundsArea: new Rectangle(0, 0, phone.w * tK, tH) });
    box.addChild(inner);
    return box;
  });
  y = row(board, y, "Туннель полёта · туда и обратно", tunnels, 16, tH + 40);
  // the deck on the carnival stage (deckLook, uiLook.lampButton.choice, uiLook.bubble)
  const cw = Math.min(186, (W - 44) / 2);
  const sell = new LampButton(tr("deck.sell"), cw, { choice: { glass: "violet", icon: "nt_key", iconSize: "key", sub: tr("deck.plusKey") }, onTap: () => sell.flash() });
  const keep = new LampButton(tr("deck.keep"), cw, { choice: { glass: "blue", icon: "ic_video", iconSize: "video", sub: tr("deck.toChat") }, onTap: () => keep.flash() });
  y = row(board, y, "Колода · кнопки ПРОДАТЬ / ОСТАВИТЬ (жми — вспышка; качаются — карту тянут к ним)", [sell, keep], 12, 80);
  anims.push((t) => {
    const k = Math.max(0, Math.sin(t * 1.5));
    sell.lean(k);
    keep.lean(Math.max(0, -Math.sin(t * 1.5)));
    sell.update(t);
    keep.update(t);
  });
  const hint = new Bubble("nt_key", tr("deck.hintSell"), tr("deck.hintRoom"), -60);
  const hint2 = new Bubble("fx_star", tr("deck.hintSurprise"), tr("deck.hintSecret"));
  const hw = new Container(), hw2 = new Container();
  hw.addChild(hint);
  hw2.addChild(hint2);
  y = row(board, y, "Колода · подсказка Bubble (ключ · сюрприз)", [hw, hw2], 12, 70);
  // the stage: a small copy, a card on the podium leaning to a side with its tag
  const stage = new Container();
  const sw = 390, sh = 520, foc = { x: sw / 2, y: 300 };
  const sc = new Scenery(sw / 2, foc, 1);
  sc.setCount("3 / 5");
  sc.show(0);
  const card = new VideoCard(1, tr("deck.video", { n: 1 }));
  card.position.set(foc.x, foc.y);
  card.scale.set(230 / 270);
  stage.addChild(sc.back, sc.floor, card);
  stage.scale.set((W - 32) / sw);
  const clip = new Graphics().rect(0, 0, sw, sh).fill({ color: palette.ink6 });
  stage.addChildAt(clip, 0);
  stage.mask = new Graphics().rect(0, 0, sw, sh).fill({ color: palette.white });
  stage.addChild(stage.mask as Graphics);
  y = row(board, y, "Колода · сцена (арка, занавес, прожекторы, табличка, подиум), карта с ярлыками +1 / В ЧАТ", [stage], 0, sh);
  anims.push((t) => {
    sc.update(t);
    card.draw(t);
    const v = Math.sin(t * 1.2);
    card.lean(v > 0 ? "s" : "g", Math.abs(v));
    card.rotation = -v * 0.12;
  });
  // the envelope, the keys pill and the clapper: their pictures
  const envPics = (["env_back", "env_flap_open", "env_front", "env_flap_closed", "env_seal", "bt_pill", "bt_medal"] as const).map((n) => pic(n, 64));
  y = row(board, y, "Колода · конверт (задник, клапан открыт, перед, клапан закрыт, печать), пилюля, медаль (хлопушка — на карте выше)", envPics, 10, 80);
  // the night wheel of the secret room (wheelLook.night): the room's prizes, its stand, its pointer clicking by
  const nightW = new WheelView([5, 20, 50, 100].map((n) => ({ kind: "stars" as const, n, rarity: 0 as const })), { night: true, pedestal: 1 });
  const nwBox = new Container();
  nwBox.addChild(nightW.root);
  const nwK = (W - 32) / (2 * nightW.ro);
  nightW.root.scale.set(nwK);
  nightW.root.position.set(nightW.ro * nwK, nightW.ro * nwK);
  let nwLast = 0;
  anims.push((t) => {
    nightW.S.theta = t * 0.4;
    nightW.update((t - nwLast) * 1000, t);
    nwLast = t;
  });
  y = row(board, y, "Ночное колесо комнаты (wheelLook.night): стекло, созвездия, серебряные цифры, обод с лампами, подставка", [nwBox], 0, nightW.ro * nwK * 2.6);

  // particles
  const back = new Emitter(true);
  const front = new Emitter(false);
  scene.addChild(back, front);
  function fx(c: Container): void {
    const b = c.getBounds();
    const p = board.toLocal({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    sparks(back, p.x + board.x, p.y + board.y, 18);
    firework(back, p.x + board.x, p.y + board.y, 14);
    confetti(front, layout().width, p.y + board.y - 60, 20);
  }
  const height = y + 40;

  // grid overlay: 4 columns, margins, gutter
  const gridG = new Graphics();
  scene.addChild(gridG);
  const drawGrid = () => {
    const m = W < 360 ? grid.marginNarrow : grid.margin;
    const col = (W - m * 2 - grid.gutter * 3) / 4;
    gridG.clear();
    for (let i = 0; i < 4; i++) gridG.rect(m + i * (col + grid.gutter), 0, col, layout().height).fill({ color: palette.cyan1, alpha: 0.05 });
  };

  // layout: the board is a column W wide in the middle; drag or wheel scrolls it
  let scroll = 0;
  const place = () => {
    const l = layout();
    const x0 = Math.max(0, (l.width - W) / 2);
    bd.resize(l.width, l.height, l.width / 2, l.height / 2);
    board.x = x0;
    gridG.x = x0;
    scroll = Math.min(0, Math.max(scroll, l.height - height));
    board.y = scroll;
    drawGrid();
  };
  onLayout(place);
  place();
  addEventListener("wheel", (e) => { scroll -= e.deltaY; place(); }, { passive: true });
  let dragY: number | null = null;
  app.canvas.addEventListener("pointerdown", (e) => { dragY = e.clientY; });
  addEventListener("pointermove", (e) => {
    if (dragY === null) return;
    scroll += e.clientY - dragY;
    dragY = e.clientY;
    place();
  });
  addEventListener("pointerup", () => { dragY = null; });

  onFrame((dt, now) => {
    const t = now / 1000;
    bd.update(t);
    for (const a of anims) a(t);
    for (const s of sheens) s.tick(now);
    back.step(dt);
    front.step(dt);
  });
  document.documentElement.classList.add("ready");
}

main().catch((e) => {
  console.error(e);
  document.body.dataset.error = String(e?.message ?? e);
});
