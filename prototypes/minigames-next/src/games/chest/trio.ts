// The newbie's three chests («ВЫБЕРИ СУНДУК»): the scenario's video comes as three closed chests that sway one after
// another. A tap on a chest opens it (the chest's own opening: it frets, the lock flies, it bursts) and its video is the
// player's for free; the two others fade. «ОТКРЫТЬ ВСЕ» opens the three for the game stars (too few: the top-up sheet,
// and the purchase goes on once the stars arrive); «ПРОДАТЬ» gives a key instead of the video, and the way on leads into
// the secret room. The page never knows which video a chest holds: the server decides (services/games/chests.py) and
// the answer is what is shown, even when it is an earlier choice than the tap (a repeat). Look: design/parts/trio.ts.
import gsap from "gsap";
import { Container, Sprite } from "pixi.js";
import { onFrame } from "../../core/loop";
import { probeHook } from "../../core/probe";
import { haptic } from "../../core/telegram";
import { uiLook } from "../../design/parts/ui";
import { trioLook } from "../../design/parts/trio";
import { ease, palette, time } from "../../design/tokens";
import { Emitter, fountain, sparks } from "../../fx/particles";
import { glow, rays } from "../../fx/textures";
import { openTopup } from "../../screens/sheets";
import { ApiError, isRetryable, wording, type ChestAnswer, type Chests } from "../../services/api";
import { chooseChests, getWallet, onWallet } from "../../services/game";
import { toast } from "../../ui/dom/toast";
import { Bubble } from "../../ui/pixi/bubble";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { LampButton } from "../../ui/pixi/lampButton";
import { slam } from "../../ui/pixi/letters";
import { Ribbon } from "../../ui/pixi/ribbon";
import { Sticker, measure, sameSize } from "../../ui/pixi/sticker";
import { sticker } from "../../design/catalog";
import { killDeep, spray, tk, type Env } from "./common";
import { ChestRig } from "./rig";
import type { SummaryResult } from "./summary";

const L = trioLook.layout, M = trioLook.motion, B = uiLook.bubble;
type Action = "one" | "all" | "sell";

type Place = { x: number; y: number; w: number };
/** Where the two buttons go: side by side, each as wide as its word at 16 px needs plus half the spare room; on a row
 * too narrow for both, stacked (the second above the first). `top`: the upper button's top edge. */
function buttonPlaces(W: number, H: number, left: string, right: string): { at: [Place, Place]; top: number } {
  const D = L.buttons, track = sticker.btnGreen.track, ratio = uiLook.lampButton.ratio.h / uiLook.lampButton.ratio.w;
  const need = [left, right].map((t) => measure(t, D.tone.size, track) / D.fit);
  const row = W - 2 * L.side - D.gap, spare = row - need[0] - need[1], y = H - Math.max(D.bottomMin, Math.min(D.bottom, H * D.bottomK));
  if (spare >= 0) {
    const [wl, wr] = need.map((n) => Math.min(D.max, n + spare / 2));
    const x0 = W / 2 - (wl + wr + D.gap) / 2;
    return { at: [{ x: x0 + wl / 2, y, w: wl }, { x: x0 + wl + D.gap + wr / 2, y, w: wr }], top: y - (Math.max(wl, wr) * ratio) / 2 };
  }
  const w = Math.min(Math.max(D.stackW, ...need), W - 2 * L.side), h = w * ratio, up = y - h - D.stackGap;
  return { at: [{ x: W / 2, y, w }, { x: W / 2, y: up, w }], top: up - h / 2 };
}

/** The ribbon, the bubble and the chests above the buttons (`top`: their top edge). The ribbon shrinks first (its word
 * never under the main words' size), then the chests; a screen still too short for chests of `min` px packs the gaps
 * tighter (`g`: the share of the gaps kept). `y0`: the ribbon's top. */
function stackLayout(W: number, H: number, top: number, count: number): { rk: number; cs: number; g: number; y0: number } {
  const cs0 = Math.min(L.chest.max, (W - 2 * L.side - 2 * L.chest.gap) / count, H * L.chest.hK);
  const minK = L.ribbon.minPx / uiLook.ribbon.title.size;
  const at = (g: number) => {
    const room = top - (L.clear + L.top) * g, rest = 2 * L.gap * g + B.h + B.tail.h;
    const rk = Math.max(minK, Math.min(L.ribbon.k, (W - L.side) / L.ribbon.w, (room - rest - Math.min(cs0, L.chest.min)) / L.ribbon.h));
    const cs = Math.min(cs0, room - rest - L.ribbon.h * rk);
    return { rk, cs, g, y0: L.top * g + Math.max(0, (room - rest - L.ribbon.h * rk - cs) * L.centerK) };
  };
  const roomy = at(1);
  return roomy.cs >= Math.min(cs0, L.chest.min) ? roomy : at(L.squeeze);
}

/** `leave` resolves when the player goes Back: the screen closes, the chests wait on the server (null). */
export function openTrio(host: Container, info: Chests, size: { w: number; h: number }, leave: Promise<void>): Promise<SummaryResult | null> {
  return new Promise((resolve) => {
    const W = size.w, H = size.h, cx = W / 2;
    const ctx = gsap.context(() => undefined);
    const run = <T,>(fn: () => T): T => {
      let r!: T;
      ctx.add(() => void (r = fn()));
      return r;
    };
    const root = new Container({ label: "trio" }), fx = new Emitter();
    const env: Env = { w: W, h: H, cx, world: root, ui: root, fx, run, ctx };
    host.addChild(root, fx);

    // ---- the stack: ribbon, bubble, the row of chests; centred in the room above the buttons ----
    const place = buttonPlaces(W, H, tk("trio.sell"), tk("trio.all"));
    const { rk, cs, g, y0 } = stackLayout(W, H, place.top, info.count);
    const hintY = y0 + L.ribbon.h * rk + L.gap * g, rowY = hintY + B.h + B.tail.h + L.gap * g + cs / 2;

    const ry = new Sprite(rays(L.rays.key, L.rays.color, L.rays.alpha, L.rays.on, L.rays.period, L.rays.tex));
    ry.anchor.set(0.5);
    ry.blendMode = "add";
    ry.width = ry.height = (cs * info.count + L.chest.gap * 2) * L.rays.k;
    ry.position.set(cx, rowY);
    ry.alpha = 0;
    const title = new Ribbon(tk("trio.title"), L.ribbon.tone);
    title.scale.set(rk);
    title.position.set(cx - (L.ribbon.w * rk) / 2, y0);
    const hint = new Bubble("ic_video", tk("trio.hint1"), tk("trio.hint2"));
    hint.position.set(cx, hintY);
    hint.alpha = 0;
    root.addChild(ry, title);

    const chests = Array.from({ length: info.count }, (_, i) => {
      const slot = new Container({ label: `chest-${i}` });
      slot.position.set(cx + (i - (info.count - 1) / 2) * (cs + L.chest.gap), rowY);
      const light = new Sprite(glow());
      light.anchor.set(0.5);
      light.blendMode = "add";
      light.tint = palette[L.chest.light.tint];
      light.width = light.height = cs * L.chest.light.k;
      light.alpha = L.chest.light.alpha;
      const rig = new ChestRig(cs);
      slot.addChild(light, rig);
      const k = cs * L.chest.hitK;
      pressable(slot, () => void act("one", i), { hit: { x: -k / 2, y: -k / 2, w: k, h: k } });
      return { slot, rig, light };
    });
    root.addChild(...chests.map((c) => c.slot), hint);

    // ---- the buttons: ПРОДАТЬ (violet) and ОТКРЫТЬ ВСЕ (green), a line under each ----
    const bar = new Container({ label: "trioButtons" });
    const D = L.buttons;
    const lamps: LampButton[] = [];
    const button = (text: string, w: number, x: number, y: number, violet: boolean, fn: () => void, into: Container): LampButton => {
      const b = new LampButton(text, w, { violet, onTap: fn, fit: w * D.fit, tone: { ...D.tone } });
      b.position.set(x, y);
      into.addChild(b);
      lamps.push(b);
      return b;
    };
    const caption = (text: string, x: number, y: number, w: number, into: Container): void => {
      const c = label(text, "caption", "gold3", { align: "center", shadow: "ink6", size: L.caption.size, wrap: w });
      c.position.set(x, y);
      into.addChild(c);
    };
    const [ps, pa] = place.at;
    const sell = button(tk("trio.sell"), ps.w, ps.x, ps.y, true, () => void act("sell", null), bar);
    const all = button(tk("trio.all"), pa.w, pa.x, pa.y, false, () => void act("all", null), bar);
    caption(tk("trio.sellGain"), ps.x, ps.y + sell.h / 2 + L.caption.dy, ps.w, bar);
    caption(tk("trio.allCost", { price: info.price }), pa.x, pa.y + all.h / 2 + L.caption.dy, pa.w, bar);
    bar.alpha = 0;
    root.addChild(bar);

    // ---- frames and the entrance ----
    const offFrame = onFrame((dt, now) => {
      const t = now / 1000;
      chests.forEach((c) => c.rig.update(dt, now));
      lamps.forEach((l) => l.update(t));
      title.update(t);
      fx.step(dt);
      ry.rotation += (dt / 1000 / L.rays.turn) * Math.PI * 2;
    });
    const tl = run(() => gsap.timeline());
    const sways: gsap.core.Tween[] = [];
    tl.to(ry, { alpha: L.rays.shown, duration: time.long3 }, 0);
    tl.from(title.scale, { x: rk * M.chestIn.from, y: rk * M.chestIn.from, duration: time.long2, ease: ease.popStrong }, M.at.ribbon);
    chests.forEach((c, i) => {
      const at = M.at.chests + i * M.at.stagger;
      tl.from(c.slot, { y: rowY + M.chestIn.dy, alpha: 0, duration: time.long1, ease: ease.pop }, at);
      tl.from(c.slot.scale, { x: M.chestIn.from, y: M.chestIn.from, duration: time.long2, ease: ease.spring }, at);
      tl.add(() => run(() => {
        sways.push(gsap.to(c.rig, { y: -M.bob.dy, rotation: M.bob.tilt, duration: M.bob.t, ease: ease.wave, yoyo: true, repeat: -1, delay: i * M.bob.lag }));
      }), at);
    });
    tl.fromTo(hint, { alpha: 0, y: hintY + M.hintRise }, { alpha: 1, y: hintY, duration: time.long1, ease: ease.pop, immediateRender: false }, M.at.hint);
    tl.fromTo(bar, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop, immediateRender: false }, M.at.buttons);

    // ---- the choice ----
    let busy = false, decided = false, wantAll = false;
    const offWallet = onWallet((w) => {
      // the stars of a top-up arrived while «open all» waited for them: the purchase goes on
      if (wantAll && !decided && w.stars >= info.price) void act("all", null);
    });
    let last: ChestAnswer | null = null;
    probeHook("trio", () => ({ chests: chests.map((c) => c.slot.getGlobalPosition()), outcome: last?.outcome ?? null }));

    async function act(action: Action, chest: number | null): Promise<void> {
      if (busy || decided) return;
      busy = true;
      haptic("press");
      try {
        const r = await chooseChests(action, chest);
        last = r;
        decided = true;
        reveal(r);
      } catch (e) {
        if (e instanceof ApiError && e.code === "no_stars") {
          wantAll = true;
          toast(tk("trio.needStars", { n: Math.max(1, info.price - getWallet().stars) }));
          busy = false;
          await openTopup();
          if (getWallet().stars >= info.price && !decided) void act("all", null);
          return;
        }
        toast(wording(e));
        // a refusal of the server (the time to choose ran out: the first video went to the chat) ends the screen
        if (!isRetryable(e)) {
          decided = true;
          run(() => exits(false));
        }
      } finally {
        busy = false;
      }
    }

    function open(i: number, at: number, tlo: gsap.core.Timeline): void {
      const c = chests[i], O = M.open, X = M.burst;
      tlo.add(() => {
        sways[i]?.kill();
        c.rig.s.tense = true;
        haptic("press");
      }, at);
      tlo.to(c.rig, { y: 0, rotation: 0, duration: time.medium1 }, at);
      tlo.to(c.slot.scale, { x: O.grow, y: O.grow, duration: O.tense, ease: ease.out }, at);
      tlo.to(c.rig.s, { lock: 1, duration: O.lock, ease: ease.out }, at + O.tense);
      tlo.add(() => {
        c.rig.s.tense = false;
        c.rig.s.open = true;
        c.rig.s.born = 0;
        haptic("big");
        const p = c.slot.position;
        sparks(fx, p.x, p.y, X.sparks, X.sparksK);
        fountain(fx, p.x, p.y, X.fountain, X.fountainK);
      }, at + O.tense + O.lock);
      tlo.fromTo(c.light, { alpha: X.flash }, { alpha: L.chest.light.alpha, duration: time.xlong2, ease: ease.out }, at + O.tense + O.lock);
      tlo.fromTo(c.light.scale, { x: c.light.scale.x * X.flashK, y: c.light.scale.y * X.flashK }, { x: c.light.scale.x, y: c.light.scale.y, duration: time.xlong2, ease: ease.out }, at + O.tense + O.lock);
    }

    function dim(i: number, at: number, tlo: gsap.core.Timeline): void {
      const c = chests[i], O = M.open;
      tlo.add(() => void sways[i]?.kill(), at);
      tlo.to(c.slot, { alpha: O.dim, duration: O.fade }, at);
      tlo.to(c.slot.scale, { x: O.shrink, y: O.shrink, duration: O.fade, ease: ease.out }, at);
    }

    function reveal(r: ChestAnswer): void {
      run(() => {
        const tlo = gsap.timeline();
        tlo.to([bar, hint], { alpha: 0, duration: time.medium3, ease: ease.in }, 0);
        if (r.outcome === "all") chests.forEach((_, i) => open(i, i * M.open.each, tlo));
        else if (r.outcome === "sell") chests.forEach((c, i) => {
          dim(i, 0, tlo);
          tlo.to(c.slot, { y: rowY + M.sell.sink, duration: M.open.fade, ease: ease.in }, 0);
        });
        else {
          const chosen = r.chest ?? 0;
          chests.forEach((_, i) => (i === chosen ? open(i, 0, tlo) : dim(i, 0, tlo)));
        }
        const line = r.outcome === "all" ? tk("trio.toChatAll") : r.outcome === "sell" ? tk("trio.sold") : tk("trio.toChat");
        const res = new Sticker({ text: line, style: "gold", tone: { size: L.result.size }, fit: W - 2 * L.side, letters: false });
        res.position.set(cx, rowY + cs / 2 + L.result.dy);
        res.alpha = 0;
        root.addChild(res);
        if (r.outcome === "sell") keyPop(tlo);
        tlo.to(res, { alpha: 1, duration: time.long1 }, M.resultAt);
        tlo.add(() => run(() => exits(r.outcome === "sell")), M.exitAt);
      });
    }

    function keyPop(tlo: gsap.core.Timeline): void {
      const K = L.key, key = pic("nt_key", K.size);
      key.position.set(cx - K.dx / 2, rowY);
      const n = new Sticker({ text: "+1", style: "btnViolet", tone: { ...K.num }, letters: true, hot: true });
      n.position.set(cx + K.dx, rowY);
      key.alpha = n.alpha = 0;
      root.addChild(key, n);
      tlo.fromTo(key.scale, { x: key.scale.x * M.sell.keyFrom, y: key.scale.y * M.sell.keyFrom }, { x: key.scale.x, y: key.scale.y, duration: time.long2, ease: ease.popStrong }, M.open.fade);
      tlo.to(key, { alpha: 1, duration: time.medium1 }, M.open.fade);
      tlo.add(() => run(() => {
        n.alpha = 1;
        slam(n);
        haptic("land");
        spray(env, M.sell.stars, "fx_star", cx, rowY);
      }), M.open.fade + time.medium3);
    }

    /** the way on: back to the wheel; after a sale also into the room (green), side by side */
    function exits(sold: boolean): void {
      const y = H - Math.max(L.buttons.bottomMin, Math.min(L.exit.bottom, H * L.buttons.bottomK)), ways = new Container({ label: "trioExits" });
      root.addChild(ways);
      if (!sold) button(tk("deck.toWheel"), Math.min(L.exit.w, W - 2 * L.side), cx, y, false, () => finish(false), ways);
      else {
        const [pw, pr] = buttonPlaces(W, H, tk("deck.toWheel"), tk("deck.toRoom")).at;
        const a = button(tk("deck.toWheel"), pw.w, pw.x, pw.y, true, () => finish(false), ways);
        const b = button(tk("deck.toRoom"), pr.w, pr.x, pr.y, false, () => finish(true), ways);
        sameSize([a.word, b.word]);
      }
      gsap.fromTo(ways, { alpha: 0, y: M.buttonRise }, { alpha: 1, y: 0, duration: time.long2, ease: ease.pop });
    }

    let closed = false;
    function close(): void {
      if (closed) return;
      closed = true;
      offFrame();
      offWallet();
      probeHook("trio", null);
      killDeep(root, gsap);
      ctx.revert();
    }
    function finish(room: boolean): void {
      if (closed) return;
      const keys = last?.outcome === "sell" ? 1 : 0, kept = last?.outcome === "all" ? info.count : last?.outcome === "sell" ? 0 : 1;
      const p = root.toGlobal({ x: cx, y: rowY });
      close();
      resolve({ kept, sold: keys, keys, room, from: { x: p.x, y: p.y } });
    }
    void leave.then(() => {
      if (closed) return;
      close();
      resolve(null);
    });
  });
}
