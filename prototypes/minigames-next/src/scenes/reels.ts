// «БАРАБАНЫ»: the slot. The scene holds what is round the theatre (the page's colour, the way back) and its life: the theatre is built,
// with every window it can open, before the scene comes in, and is taken down with its pictures when the player goes. The theatre itself
// is games/reels/stage.ts, how it is played games/reels/machine.ts, every number of the look design/parts/reels.ts.
import { Container, Sprite, Texture, type TextureSource } from "pixi.js";
import { aheadAtRest, drawAhead, runAhead, type Step } from "../core/ahead";
import { acquire, addLazyBundles, drop, park, warm, warmSpread } from "../core/assets";
import { coolLater, dropLater, fetchLater, putLater, sizeLater, sourceOf } from "../core/later";
import type { Layout } from "../core/layout";
import { nextFrame, onFrame, quietFor, setIdle } from "../core/loop";
import { back, go, navBusy, register, top, type Scene, type Show } from "../core/nav";
import { probeHook } from "../core/probe";
import { backSpot, on as tgOn } from "../core/telegram";
import { layout, onLayout } from "../core/viewport";
import { LATER_SHEETS, SHOW_ART } from "../design/art";
import { ease, time } from "../design/tokens";
import { PREVIEW_COLS, reelsLook } from "../design/parts/reels";
import { couponLook } from "../design/parts/reelsCoupon";
import { deskLook } from "../design/parts/reelsDesk";
import { shellLook } from "../design/parts/shell";
import { topLook } from "../design/parts/reelsTop";
import { uiLook } from "../design/parts/ui";
import { demoPeek, dropPieces, piecesOf } from "../games/chest/peek";
import { dropSalePictures, openSaleOver, salePageAhead, salePictures, samples, shopOf, type SaleOver } from "../games/reels/saleOver";
import { Acts } from "../games/reels/acts";
import { ember } from "../games/reels/ember";
import { statesLook } from "../design/parts/reelsStates";
import { pageAhead } from "../games/reels/lights";
import { lightAhead } from "../games/reels/win/lights";
import { Machine, type Note } from "../games/reels/machine";
import { dropParts } from "../games/reels/parts";
import { programsAhead } from "../games/reels/programs";
import { rehearsal } from "../games/reels/rehearsal";
import { triesWord, words } from "../i18n/reels/ru";
import { openShop, openStars } from "../screens/sheets";
import { stopTree } from "../screens/sheets/base";
import { dropReelsRules, openReelsRules, reelsRulesAhead, reelsRulesSources } from "../screens/sheets/reelsRules";
import { ApiError, DEMO, dev } from "../services/api";
import { shortOpened } from "../services/events";
import { getWallet, inPractice, onWallet, practicePeeks, practiceReady, triesZeroEpoch } from "../services/game";
import { REELS_START, reelsCaught, reelsChance, reelsChosen, reelsFate, reelsGearsNext, reelsKeep, reelsLeft, reelsOver, reelsPaid, reelsPlay, reelsReturn, reelsSale, reelsSeen, reelsTeasePeeks, reelsWaits, reelsWallet, reelsWant, renewTeasePeeks, type Fate, type Fated, type ReelsPlay } from "../services/reels";
import { num, t } from "../services/i18n";
import { reloadOnce } from "../services/reload";
import { reach } from "../ui/dom/down";
import { notice, noticeError } from "../ui/notice";
import { markIntroDone } from "../services/intro";
import { openPages } from "../ui/pixi/atlas";
import { ownArrow, type BackArrow } from "../ui/pixi/back";
import { plate } from "../ui/pixi/frames";
import { Label, label, pic, pressable, sourcesOf } from "../ui/pixi/kit";

const ID = "reels", S = reelsLook.stage;
/** what one frame of the making gives to it, ms: `least`, and what the home under it has left of `frame`; one that is late already gives a part of the next one's time too: a step a frame made the way in longer */
const SLICE = { least: 6, frame: 12, late: { least: 14, frame: 34 } }; // not-look: shares of one 16.7 ms frame and of two
const slice = (): number => {
  const gone = performance.now() - Number(document.timeline?.currentTime ?? 0), { least, frame } = gone + SLICE.least > SLICE.frame + SLICE.least / 2 ? SLICE.late : SLICE; // not-look: half of the least is still there
  return Math.max(least, frame - gone);
};
/** what a frame of the resting reels gives to the making of the rare shows, ms */
const SHOWS = 4; // not-look: a share of the 16.7 ms frame
/** what a frame gives to the rehearsal, ms */
const REHEARSE = 2; // not-look: a share of the 16.7 ms frame
/** the pictures of the rare shows go to the graphics card once the way in is over, s; if they did not come, they are asked for again after `again` s; they leave the card once nothing was drawn with them for `idle` ms */
const LATER = { rest: 1.8, again: 2, idle: 1000 }; // not-look: the network's times
const SHOWS_ART: readonly string[] = [...new Set(Object.values(SHOW_ART).flat())], DEMO_SHEETS: readonly string[] = ["demo"], NONE: readonly string[] = [];
/** what this spin's shows are drawn with (`SHOW_ART`) */
const artOf = (show: ReelsPlay): readonly string[] => {
  const big = show.stars >= reelsLook.flow.big;
  return (Object.keys(SHOW_ART) as (keyof typeof SHOW_ART)[]).flatMap((k) => ((k === "big" ? big : show[k]) ? SHOW_ART[k] : NONE));
};
/** the page's colour reaches so far over the screen's edge, units: it shakes with the theatre */
const BLEED = 90; // not-look: more than the strongest blow moves it
/** the pages of small pictures the theatre was still drawing into: one of letters, one of art */
const PAGES = 2; // not-look: ui/pixi/atlas.ts
/** ms the tickets' window that a press on the emerald has opened hears no finger, and again after each tap in that time: who taps on buys nothing by it */
const DEAF = 600; // not-look: longer than the pause that opens it
/** when the page last started over for the pictures of a prize */
const LOST = "lbReelsLost";

/** the lights that are painted point by point: they need nothing but the processor, and stay between two visits */
const paints = (): Step[] => [...pageAhead(), ...lightAhead(), () => void ember()];

class Reels implements Scene {
  id = ID;
  root = new Container({ label: ID });
  private acts!: Acts;
  private machine!: Machine;
  /** the page's colour round the reels, in the theatre: over them, under them, at both sides */
  private ground!: Sprite[];
  /** the way back where Telegram has none (ui/pixi/back.ts), in the theatre too (it shares a batch with what flies there), and where it stands on
   *  the screen: no blow moves it */
  private arrow: BackArrow | null = null;
  private arrowPerch: Container | null = null;
  /** calm top-center buy-attempts / demo pill (text switches without showing «Демо» over real spins or real wins) */
  private buyBtn: Container | null = null;
  private buyTxt: Label | null = null;
  private buyPerch: Container | null = null;
  private inDemo = false;
  private buyX = 0;
  private buyScale = 1;
  /** the light on it as a won coupon flies in (in the arrow's own batch: the clockwork of the next spin may be on already) */
  private glint!: Sprite;
  private glintK = 1;
  private arrowX = 0;
  /** the middle of the two */
  private topY = 0;
  private built = false;
  /** the theatre is as wide as the screen; what of the page's colour over and under it is drawn: nothing where the arch and the console hide it */
  private narrow = false;
  private readonly seen = [true, true];
  /** the home under the game has given the GPU back */
  private alone = false;
  private s = 1;
  /** for which screen it was placed the last time */
  private seated: Layout | null = null;
  private stops: (() => void)[] = [];
  /** the pictures of the rare shows are here and drawn once */
  private made = false;
  /** the page of the discount is made ahead */
  private staged = false;
  /** what the show that comes, or stands, is drawn with */
  private art = NONE;
  /** a spin already waits for them */
  private hurry: (() => void) | null = null;
  /** a prize waits for them */
  private urgent = false;
  /** there is something of the rare shows to make in this frame, if it is theirs (`turn`) */
  private due = false;
  /** s the screen has been drawn: they come after `LATER.rest` */
  private rested = 0;
  /** a press on the emerald has asked for the tickets' window; until when no finger is heard once it stands (`DEAF`) */
  private asked = false;
  private deaf = 0;
  /** a prize waits for the finger: neither the arrow nor Telegram's Back leads away from it */
  private kept = false;
  private played = false;
  /** Every entry starts with the rules, before a spin or a waiting prize. */
  private intro: "pending" | "open" | "done" = "done";
  private scenery: Promise<void> = Promise.resolve();
  /** what is left of the rehearsal (`rehearsal`) */
  private first: Step[] = [];
  private more: Step[] = [];

  async prepare(): Promise<void> {
    this.tearDown();
    void programsAhead();
    // what is painted by code needs none of the pictures: it is made while they are on their way
    const ahead = paints();
    let here = false;
    const come = addLazyBundles().then(() => acquire("reels", ID, undefined, true, true)).finally(() => (here = true));
    come.catch(() => undefined);
    // (a frame that sends a picture to the graphics card is long without it)
    for (; !here; await nextFrame()) runAhead(ahead, SLICE.least);
    await come;
    sizeLater(LATER_SHEETS);
    this.fit(layout());
    const parts = this.build();
    const part = (): void => void (parts.next().done || ahead.push(part));
    ahead.push(part);
    while (!runAhead(ahead, slice())) await nextFrame();
    const { from, to } = this.machine.stage.solid;
    const { made, first, more } = rehearsal(to - from);
    this.first = first;
    this.more = more;
    made.unshift(...this.machine.stage.words(), ...this.machine.stage.first());
    reelsRulesAhead(made);
    while (!runAhead(made, slice())) await nextFrame();
    const { falling, wind, spin, tense, magic, win, tally, tickets, life, board, desk, root } = this.machine.stage;
    await this.warm([...falling, wind.words, spin.behind, spin.over, spin.glare, spin.air, magic.body, tense.frame, tense.glare, win.ground, win.dark, win.under, win.mid, win.over, tally.body, tally.shine, tickets.body, tickets.shine, life.shine, board, ...(this.inDemo ? [desk.demoArch] : []), ...(this.buyBtn ? [this.buyBtn] : [])], undefined, slice);
    // a small picture that is in none of these (a digit of the price, the edge of a card) may be the first on its page: the page goes now, not in the middle of a show
    warm(openPages(PAGES));
    // and what stands there from the first frame: that frame sends nothing
    const stand = new Container();
    drawAhead(root, stand);
    this.root.addChildAt(root, 0); // not-look: under the way to the red page
    await nextFrame();
    stand.destroy();
  }
  /** the reels rest and nothing of a win flies: what is made in this frame stops nothing he looks at */
  private get calm(): boolean {
    const { busy, stage } = this.machine;
    return !busy && !stage.flock.left && !stage.coins.count && this.intro === "done" && !navBusy() && top()?.id === ID;
  }
  /** this frame belongs to the rare shows: only as the reels rest, or at once if a spin waits for them. The rehearsal then waits: one thing a frame. */
  private get turn(): boolean {
    return this.due && (this.urgent || this.calm);
  }
  /** What the big win, the discount, the gears and the coupon are made of, and their pictures, come once the reels stand: the way in does not wait for them, and no reels run while
   *  they are made: a phone has nothing to spare then. A spin that needs them runs its reels until they are here (`Machine`). */
  private async bring(): Promise<void> {
    const { machine } = this, gone = (): boolean => !this.built || this.machine !== machine;
    this.rested = 0;
    this.urgent = this.due = this.made = this.staged = false;
    const come = this.sheets(gone);
    await new Promise<void>((done) => (this.hurry = done));
    if (gone()) return;
    // false: he has gone
    const turn = async (): Promise<boolean> => {
      do await nextFrame();
      while (!gone() && !this.turn);
      return !gone();
    };
    this.due = true;
    const steps = machine.stage.steps();
    do if (!(await turn())) return;
    while (!runAhead(steps, this.urgent ? SLICE.least : SHOWS));
    // on a slow net the rehearsal has the frames until the pictures are here
    this.due = false;
    await come;
    if (gone()) return;
    this.due = true;
    for (const name of LATER_SHEETS) {
      if (!(await turn())) return;
      warm([putLater(name)]);
    }
    const { way, big, gears, coupon, gala } = machine.stage;
    await this.warm([way.body, big, big.over, big.near, gears.veil, gears.root, gears.over, coupon.back, coupon.body, coupon.lights, gala.back, gala.body, gala.lights], turn);
    if (gone()) return;
    warm(openPages(PAGES)); // as in `prepare`
    this.due = false;
    this.made = true;
    void this.theatre();
  }
  /** The red page of a discount, then that of one video, is made once ahead, last of all: its pictures come, its parts are made in the frames in which nothing moves. */
  private async theatre(): Promise<void> {
    const { machine } = this, gone = (): boolean => !this.built || this.machine !== machine;
    // no network: the page's own way in asks for them again
    if (!(await salePictures().then(() => true, () => false)) || gone()) return;
    for (const shop of samples)
      for (const steps = salePageAhead(shop); steps.length; ) {
        await nextFrame();
        if (gone()) return;
        if (this.calm && !this.first.length && !this.more.length) runAhead(steps, SHOWS);
      }
    this.staged = true;
  }
  /** The reels run to a discount or to one video: the page's numbers are written and its pictures go to the graphics card before they stand. */
  private async pageComes(show: ReelsPlay): Promise<void> {
    const { machine } = this;
    if (!(await salePictures().then(() => true, () => false))) return;
    for (const steps = salePageAhead(shopOf(show)); steps.length && this.built && this.machine === machine; await nextFrame()) runAhead(steps, REHEARSE);
  }
  /** The pictures of the show that comes go to the graphics card, one a frame, while the reels still run or before its board opens. For every show at once they were 41 MiB of it all the visit. */
  private raise(): Promise<void> {
    const { machine, art } = this;
    return warmSpread(art.map((name) => sourceOf(name)), () => this.made && this.machine === machine);
  }
  /** their pictures are here, not yet on the graphics card; asked for until they come */
  private async sheets(gone: () => boolean): Promise<void> {
    const { board } = this.machine.stage;
    // asked first if he has gone: nothing is fetched for a scene that was left
    for (let lost = 0; !gone() && !(await fetchLater(LATER_SHEETS).then(() => true, () => false)); ) {
      if (gone()) return;
      if (board.says === "coming" && ++lost >= statesLook.lost.times) void this.startOver();
      await new Promise((done) => setTimeout(done, LATER.again * 1000));
    }
  }
  /** The code of a spin and of a win runs once before the player's own needs it (games/reels/rehearsal.ts), a little a frame once the way in is over.
   *  `first` creates no canvases and uploads nothing, so it warms cleanly while «КАК ИГРАТЬ» rests and avoids competing with the spin launch. */
  private async rehearse(): Promise<void> {
    const { machine, first, more } = this;
    // (the frame that takes the home off the graphics card is full without it)
    for (let alone = this.alone; this.built && this.machine === machine && first.length + more.length; alone = this.alone, await nextFrame()) {
      if (alone !== this.alone || navBusy() || this.turn) continue;
      if (first.length) {
        const rulesIdle = this.intro === "open" && quietFor(0);
        const playReady = this.intro === "done" && (this.calm || !machine.stage.wind.slipped);
        if (rulesIdle || playReady) runAhead(first, REHEARSE);
      } else if (this.calm) runAhead(more, REHEARSE);
    }
  }
  /** A prize waits for pictures that this page cannot get any more: with the page it comes again, the server keeps it. */
  private async startOver(): Promise<void> {
    const { machine } = this;
    try {
      const last = Number(sessionStorage.getItem(LOST)), now = Date.now();
      if (now - last < statesLook.lost.gapMs) return;
      await reach();
      // while the page was asked for, they may have come, or he has gone
      if (!this.built || this.machine !== machine || machine.stage.board.says !== "coming") return;
      if (reloadOnce()) sessionStorage.setItem(LOST, String(now));
    } catch {
      /* no connection, or the storage is off: they are asked for again */
    }
  }
  /** The theatre, a part at a time (`Machine.parts`), then each thing takes its place. */
  private *build(): Generator<void, void> {
    /** `?late=6` in the demo: every answer comes so many seconds later */
    const late = Number(dev("late"));
    this.alone = this.kept = false;
    this.acts = new Acts();
    this.seen.fill(true);
    this.ground = Array.from({ length: 4 }, () => { // not-look: four sides
      const s = new Sprite(Texture.WHITE);
      s.tint = S.back;
      return s;
    });
    this.machine = new Machine({
      acts: this.acts, start: REELS_START, play: () => this.play(late), paid: reelsPaid, seen: reelsSeen, waits: reelsWaits, keep: reelsKeep, caught: reelsCaught, chance: reelsChance, gearsNext: reelsGearsNext, sale: reelsSale, page: (show, covered) => this.pageOf(show, covered),
      wallet: reelsWallet, fate: (f) => this.chosen(f), over: reelsOver, note: (n) => this.note(n), missed: (show) => this.missed(show), comes: (show) => this.comes(show),
      away: () => back(), failed: (e) => this.failed(e),
      shop: async (pressed) => void (await (pressed ? this.shop() : openShop())), topup: () => void openStars(), free: () => this.free() && this.intro === "done",
      scenery: (show) => {
        if (show && !(this.art = artOf(show)).length) return null;
        this.urgent = !this.made;
        this.hurry?.();
        if (show) return this.made ? this.raise() : this.scenery.then(() => this.raise());
        return this.made ? null : this.scenery;
      },
      // a discount, a won video and the gears are not left by a slip
      arrow: (on) => {
        this.kept = !on;
        this.updateBuyBtn();
        if (!this.arrow) return;
        this.arrow.interactiveChildren = on;
        const k = on ? 1 : reelsLook.flow.arrowK; // not-look: its own size
        this.acts.to(this.arrow, { alpha: on ? 1 : 0, duration: reelsLook.flow.arrowS, ease: on ? ease.out : ease.in, overwrite: true });
        this.acts.to(this.arrow.scale, { x: k, y: k, duration: reelsLook.flow.arrowS * (on ? 2 : 1), ease: on ? ease.popStrong : ease.out, overwrite: true });
      },
      home: () => this.taken(),
      state: () => this.updateBuyBtn(),
      zeroEpoch: triesZeroEpoch,
    });
    yield;
    yield* this.machine.parts();
    this.arrow = ownArrow(() => back());
    if (this.arrow) {
      this.glint = pic("fx_glint", couponLook.taken.glint.size);
      this.glintK = this.glint.scale.x;
      this.glint.visible = false;
      this.arrow.addChild(this.glint);
    }
    this.ground.forEach((g, i) => this.machine.stage.root.addChildAt(g, i));
    const B = topLook.buy;
    const buy = new Container({ label: "buyTries" });
    const bg = plate(B.w, B.h, B.plate);
    bg.anchor.set(0.5);
    const txt = label(words.buyTriesReal, "hot", { align: "center", fit: B.w - 2 * B.padX });
    txt.y = -txt.drop;
    buy.addChild(bg, txt);
    pressable(buy, () => void (!this.kept && this.intro === "done" && this.free() && this.shop(true)), { hit: { x: -B.w / 2, y: -B.h / 2, w: B.w, h: B.h } });
    pressable(this.machine.stage.desk.demoArch, () => void (!this.kept && this.intro === "done" && this.free() && this.shop(true)), { hit: deskLook.demoArch.hit });
    this.buyTxt = txt;
    this.buyBtn = buy;
    this.buyPerch = new Container({ label: "buyPerch" });
    this.buyPerch.addChild(buy);
    this.updateBuyBtn();
    if (this.arrow) {
      this.arrowPerch = new Container({ label: "perch" });
      this.arrowPerch.addChild(this.arrow);
      this.machine.stage.root.addChild(this.arrowPerch);
    }
    this.machine.stage.root.addChild(this.buyPerch);
    this.root.addChild(this.machine.stage.root, this.machine.stage.way.body);
    this.built = true;
    yield;
    yield* this.seating(layout());
  }
  /** What the theatre can show is drawn once where nobody sees it, `ms` of it a frame: its pictures and letters are on the graphics card. */
  private async warm(all: Container[], turn = (): Promise<unknown> => nextFrame().then(() => true), ms = (): number => 0): Promise<void> {
    let end = performance.now() + ms();
    const stand = new Container();
    for (const c of all) {
      const p = c.parent!, at = p.getChildIndex(c);
      const hid: Container[] = [];
      const show = (n: Container): void => {
        if (!n.visible) hid.push(n);
        n.visible = true;
        for (const k of n.children) show(k);
      };
      show(c);
      drawAhead(c, stand);
      for (const n of hid) n.visible = false;
      p.addChildAt(c, at);
      if (performance.now() < end) continue;
      if (!(await turn())) break;
      end = performance.now() + ms();
    }
    stand.destroy();
  }

  enter(): void {
    const touch = (e: Event): void => {
      this.machine.stage.wind.touch();
      const now = performance.now();
      if (now > this.deaf) return;
      this.deaf = now + DEAF;
      e.stopPropagation();
    };
    addEventListener("pointerdown", touch, true);
    this.stops.push(() => removeEventListener("pointerdown", touch, true), onFrame(this.frame), onLayout((l) => this.place(l)), onWallet(() => {
      this.machine.sync();
      this.updateBuyBtn();
    }), setIdle(this.quiet));
    if (DEMO) {
      // the demo page's own button
      const want = (): void => {
        if (this.intro !== "done" || this.machine.busy) return;
        reelsWant();
        this.machine.press();
      };
      addEventListener("lbVideo", want);
      this.stops.push(() => removeEventListener("lbVideo", want));
    }
    const returned = (): void => void this.returned();
    document.addEventListener("visibilitychange", returned);
    this.stops.push(() => document.removeEventListener("visibilitychange", returned), tgOn("activated", returned));
    // the screen was turned or resized while the theatre was put together
    if (layout() !== this.seated) this.place(layout());
    probeHook(ID, () => this.report());
    this.stops.push(() => probeHook(ID, null));
    this.machine.sync();
    this.updateBuyBtn();
    this.machine.stage.arrive(time.sceneOut);
    this.intro = "pending";
    this.machine.stage.desk.interactiveChildren = false;
    this.scenery = this.bring().catch((e: unknown) => console.error(e));
    void this.rehearse();
    this.prizePeeks = false;
    this.stops.push(reelsTeasePeeks(this.loadTeasePeeks));
  }
  private prizePeeks = false;
  private prizePeekUrls: readonly (string | null)[] = [];
  private peekUrls: string[] = Array.from({ length: PREVIEW_COLS }, () => "");
  private peekDemo = false;
  /** Loads blurred video previews for the reels' near-miss video card flip (lazy, after enter, never during prepare/open-budget).
   *  Detaches changed/removed slots synchronously so withdrawn videos are never shown, invalidates earlier loads up front,
   *  and pre-warms textures 1 per frame before binding while preserving winning chest previews. */
  private loadTeasePeeks = async (urls: readonly string[]): Promise<void> => {
    if (this.prizePeeks) return;
    const { machine } = this, mine = ++this.peeked;
    const next = Array.from({ length: PREVIEW_COLS }, (_, i) => urls[i] || "");
    const hasUrls = next.some(Boolean), isDemo = !hasUrls && demoPeek();
    if (!hasUrls && !isDemo) {
      this.peekDemo = false;
      this.peekUrls.fill("");
      machine.stage.peekTease.setPieces([]);
      dropPieces(this.prizePeekUrls);
      return;
    }
    if (isDemo) {
      if (this.peekDemo) return;
      this.peekUrls.fill("");
      machine.stage.peekTease.setPieces([]);
      dropPieces(this.prizePeekUrls);
      const got = await piecesOf(new Array<null>(PREVIEW_COLS).fill(null)).catch(() => null);
      if (!got || this.prizePeeks || !this.built || this.machine !== machine || mine !== this.peeked) return;
      await warmSpread(got.flatMap((p) => (p ? [p.frames[0].source] : [])), () => !this.prizePeeks && this.built && this.machine === machine && mine === this.peeked);
      if (this.prizePeeks || !this.built || this.machine !== machine || mine !== this.peeked) return;
      machine.stage.peekTease.setPieces(got);
      this.peekDemo = true;
      return;
    }
    this.peekDemo = false;
    let needLoad = false;
    for (let i = 0; i < PREVIEW_COLS; i++) {
      if (next[i] === this.peekUrls[i]) continue;
      machine.stage.peekTease.clearSlot(i);
      this.peekUrls[i] = "";
      if (next[i]) needLoad = true;
    }
    dropPieces([...next, ...this.prizePeekUrls]);
    if (!needLoad) return;
    const got = await piecesOf(next).catch(() => null);
    if (!got || this.prizePeeks || !this.built || this.machine !== machine || mine !== this.peeked) return;
    await warmSpread(got.flatMap((p) => (p ? [p.frames[0].source] : [])), () => !this.prizePeeks && this.built && this.machine === machine && mine === this.peeked);
    if (this.prizePeeks || !this.built || this.machine !== machine || mine !== this.peeked) return;
    machine.stage.peekTease.setPieces(got);
    for (let i = 0; i < PREVIEW_COLS; i++) this.peekUrls[i] = got[i] ? next[i] : "";
  };
  private async renewPeeks(released?: void | Promise<unknown>): Promise<void> {
    const mine = ++this.peeked;
    this.prizePeeks = true;
    this.prizePeekUrls = [];
    this.peekDemo = false;
    this.peekUrls.fill("");
    this.machine.stage.peekTease.setPieces([]);
    await released;
    if (!this.built || mine !== this.peeked) return;
    this.prizePeeks = false;
    renewTeasePeeks(this.loadTeasePeeks);
  }
  /** nothing stands over the reels, and the page is before him */
  private free(): boolean {
    return !document.hidden && !navBusy() && top()?.id === ID;
  }
  private rules(): void {
    if (this.intro !== "pending" || !this.free() || !this.machine.stage.landed) return;
    this.intro = "open";
    void openReelsRules().finally(() => { // frame-ok: once per entry
      this.intro = "done";
      this.machine.stage.desk.interactiveChildren = true;
    });
  }
  holdsBack(): boolean {
    return this.kept;
  }
  /** The way home: the arch and the console part at once, the page's colour comes over the reels, and the home out of it. */
  outro(): Show | null {
    if (!this.built) return null;
    const { acts, root } = this, V = reelsLook.entry.veil, N = shellLook.nav, L = layout(), veil = this.ground[0];
    this.machine.stage.depart();
    return async (_, home) => {
      root.addChild(veil);
      veil.position.set(0);
      veil.setSize(L.width, L.height);
      await acts.end(acts.fromTo(veil, { alpha: 0 }, { alpha: 1, delay: V.at, duration: V.s, ease: ease.in }));
      for (const c of root.children) c.visible = c === veil;
      if (home) {
        const settle = (): void => void home.position.set((L.width / 2) * (1 - home.scale.x), (L.height / 2) * (1 - home.scale.y));
        home.alpha = 1;
        acts.fromTo(home.scale, { x: N.sceneInScale, y: N.sceneInScale }, { x: N.sceneRestScale, y: N.sceneRestScale, duration: time.sceneIn, ease: ease.out, onUpdate: settle });
        settle();
      }
      await acts.end(acts.to(veil, { alpha: 0, duration: time.sceneIn, ease: ease.out }));
    };
  }
  leave(): void {
    for (const s of this.stops) s();
    this.stops = [];
    this.tearDown();
  }
  private tearDown(): void {
    if (!this.built) return;
    this.peeked++;
    this.prizePeekUrls = [];
    this.peekDemo = false;
    this.peekUrls.fill("");
    this.built = false;
    this.first = [];
    this.more = [];
    this.page?.drop();
    this.page = null;
    dropSalePictures();
    this.machine.quit();
    reelsLeft();
    this.acts.kill();
    stopTree(this.root);
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    this.buyBtn = null;
    this.buyTxt = null;
    this.buyPerch = null;
    this.arrow = null;
    this.arrowPerch = null;
    this.intro = "done";
    dropReelsRules();
    dropParts();
    dropPieces();
    this.made = false;
    dropLater(LATER_SHEETS);
    drop("reels", ID);
  }

  // ---- the place ----
  private fit(l: Layout): { x: number; y: number; h: number } {
    const top = l.safe.top, foot = Math.max(0, l.safe.bottom - S.foot), h = l.height - top - foot;
    this.s = Math.min(l.width, h * S.ratio) / S.w;
    return { x: (l.width - S.w * this.s) / 2, y: top, h };
  }
  private place(l: Layout): void {
    for (const _ of this.seating(l));
  }
  private *seating(l: Layout): Generator<void, void> {
    this.seated = l;
    const { x, y, h } = this.fit(l), BK = topLook.back, one = (S.w * this.s) / BK.of;
    this.narrow = x <= 0;
    this.machine.stage.quake.seat(x, y, this.s);
    this.machine.stage.way.place(l, x, y, this.s);
    yield* this.machine.stage.seating(h / this.s, (l.height - y - h) / this.s, y / this.s, l.width / this.s);
    // not under the reels: a phone pays for every pixel drawn, and there it was a whole screen of them in every frame
    const { from, to } = this.machine.stage.solid, left = -x / this.s, over = y / this.s, wide = l.width / this.s, foot = (l.height - y) / this.s;
    this.ground.forEach((g, i) => {
      if (i < 2) {
        g.position.set(left - BLEED, i ? to : -over - BLEED);
        g.setSize(wide + 2 * BLEED, (i ? foot - to : over + from) + BLEED);
      } else {
        g.position.set(i > 2 ? S.w : left - BLEED, from);
        g.setSize(x > 0 ? BLEED - left : 0, to - from);
      }
    });
    const B = topLook.buy;
    const side = Math.max(BK.x * one, uiLook.back.size / 2 + BK.air);
    this.arrowX = l.rtl ? l.width - side : side;
    this.topY = y + (l.safe.top > 0 ? BK.under : Math.max(BK.y * one, side));
    this.buyX = l.width / 2;
    const avail = Math.max(B.minW, l.width - 2 * (side + uiLook.back.size / 2 + B.gap));
    this.buyScale = Math.min(1, avail / B.w);
    this.still();
    // a won coupon flies into the way back: the arrow, or off the screen under Telegram's own Back
    const way = this.arrow ? { x: this.arrowX, y: this.topY } : backSpot();
    this.machine.stage.coupon.seat((way.x - x) / this.s, (way.y - y) / this.s);
    if (this.arrow) this.arrow.arrow.scale.x = l.rtl ? -1 : 1;
  }

  /** The arrow and the calm buy-attempts pill keep their place and size on the screen while the theatre shakes */
  private still(): void {
    const { x, y, scale } = this.machine.stage.root;
    if (this.arrowPerch) {
      this.arrowPerch.scale.set(1 / scale.x); // not-look: its own size
      this.arrowPerch.position.set((this.arrowX - x) / scale.x, (this.topY - y) / scale.x);
    }
    if (this.buyPerch && !this.buyPerch.destroyed) {
      this.buyPerch.scale.set(this.buyScale / scale.x);
      this.buyPerch.position.set((this.buyX - x) / scale.x, (this.topY - y) / scale.x);
    }
  }
  private nextAction(): "real" | "demo" {
    return reelsWallet().tries < 1 ? "demo" : "real";
  }
  private demoBanner(): boolean {
    if (this.kept || this.machine.sleeping || this.machine.stage.board.says !== null) return false;
    const spin = this.machine.spinMode;
    if (spin === "demo") return true;
    if (spin === "real") return false;
    if (reelsWaits() !== null) return false;
    if (this.machine.resultMode === "real") return false;
    return this.nextAction() === "demo";
  }
  private updateBuyBtn(): void {
    if (!this.buyBtn || !this.buyTxt || this.buyBtn.destroyed || this.buyTxt.destroyed) return;
    const demo = (this.inDemo = this.demoBanner());
    const buyOnly =
      !demo &&
      !this.kept &&
      !this.machine.sleeping &&
      this.machine.stage.board.says === null &&
      this.machine.spinMode === "none" &&
      reelsWaits() === null &&
      this.nextAction() === "demo";
    this.machine.stage.setDemo(demo);
    // In demo mode, the sculpted silver arch («ДЕМО») and curved «БЕЗ ПРИЗОВ» plaque replace the top pill completely;
    // keep the small top-center «Купить попытки» pill only when showing a settled real win at 0 tries.
    this.buyBtn.visible = buyOnly;
    this.buyBtn.eventMode = buyOnly ? "static" : "none";
    if (buyOnly && this.buyTxt.text !== words.buyTriesReal) {
      this.buyTxt.text = words.buyTriesReal;
      this.buyTxt.y = -this.buyTxt.drop;
    }
  }
  private buySources(): TextureSource[] {
    if (!this.buyBtn || this.buyBtn.destroyed) return [];
    const out = new Set<TextureSource>();
    sourcesOf(this.buyBtn, out);
    if (this.inDemo) sourcesOf(this.machine.stage.desk.demoArch, out);
    return [...out];
  }

  // ---- what the machine asks for ----
  /** a won coupon has flown into the way back: the arrow is struck, rings, and glints once and again: there it waits for him */
  private taken(): void {
    if (!this.arrow) return;
    const { acts, glint, arrow: { arrow } } = this, T = couponLook.taken, G = T.glint, d = Math.sign(arrow.scale.x), k = this.glintK;
    acts.line().to(arrow.scale, { x: d * T.k, y: T.k, duration: T.downS, ease: ease.out }).to(arrow.scale, { x: d, y: 1, duration: T.s, ease: ease.spring }); // not-look: its own size
    acts.fromTo(arrow, { rotation: -T.turn }, { rotation: 0, duration: T.turnS, ease: ease.spring });
    glint.position.set(G.x, G.y);
    const tl = acts.line({ onComplete: () => void (glint.visible = false) });
    for (let i = 0; i < G.n; i++) {
      tl.set(glint, { visible: true, alpha: 1 }, i * G.lag).fromTo(glint.scale, { x: 0, y: 0 }, { x: k * G.k, y: k * G.k, duration: G.s / 2, ease: ease.out, yoyo: true, repeat: 1 }, i * G.lag)
        .fromTo(glint, { rotation: 0 }, { rotation: T.turnS * Math.PI, duration: G.s }, i * G.lag);
    }
  }
  private async play(late: number): Promise<ReelsPlay> {
    if (late) await new Promise((done) => setTimeout(done, late * 1000));
    const show = await reelsPlay();
    // whoever has played does not need the home's tutorial
    if (!this.played) markIntroDone();
    this.played = true;
    return show;
  }
  /** He came for a spin and has no tickets. */
  private async shop(buyButton = false): Promise<void> {
    if (this.asked) return;
    if (buyButton) this.machine.demoBuy();
    this.asked = true;
    shortOpened("tries", 1);
    try {
      await openShop();
    } finally {
      this.asked = false;
    }
  }
  /** The choice is made at once; the server says a moment later what has come of it. */
  private async chosen(f: Fate): Promise<Fated> {
    const { machine } = this;
    const came = await reelsFate(f);
    if (!this.built || this.machine !== machine) return came;
    // another device was quicker, or the server's time ended before this page's
    if (came === "late" || (f !== "keep" && came === "kept")) this.note("late");
    else {
      void this.renewPeeks();
      if (f !== "sell" && came === "sold") notice("alert", words.notes.soldElsewhere);
    }
    return came;
  }
  private note(n: Note): void {
    // Expired prizes skip the chest page, so there is no page close to release their films.
    if (this.built && (n === "late" || n === "saleOver")) void this.renewPeeks();
    if (n === "late") notice("alert", t("reels.late"));
    else notice(n === "saleOver" ? "alert" : n === "slow" ? "net" : "done", words.notes[n]);
  }
  /** He has gone before the reels stood: the home tells what they brought. What waits for his choice waits there. */
  private missed({ stars, tries, coupon }: ReelsPlay): void {
    const N = words.notes;
    if (stars) notice("stars", N.stars.replace("{n}", num(stars)));
    else if (tries) notice("tries", N.tries.replace("{n}", triesWord(tries)));
    else if (coupon) notice("done", N.coupon.replace("{n}", String(coupon)));
  }
  /** What the red page needs, while the reels still run: a blurred piece for each chest. The ones before them go. */
  private peeked = 0;
  private async comes(show: ReelsPlay): Promise<void> {
    if (!show.sale && !show.video) return;
    this.prizePeeks = true;
    const mine = ++this.peeked;
    void this.pageComes(show);
    // the demo has no videos: `&peek` shows its drawn ones over the chests too
    const { machine } = this;
    let urls: readonly (string | null)[] | undefined = show.peeks;
    if (inPractice() && !urls?.some(Boolean)) {
      await practiceReady();
      if (!this.built || this.machine !== machine || mine !== this.peeked || !inPractice()) return;
      urls = practicePeeks(PREVIEW_COLS);
    }
    if (demoPeek()) urls = new Array<null>(PREVIEW_COLS).fill(null);
    // Warm the real chest previews separately. Only the random teasers go on the reels.
    if (!urls?.length) return;
    this.prizePeekUrls = urls;
    const got = await piecesOf(urls);
    if (!this.built || this.machine !== machine || mine !== this.peeked) return;
    await warmSpread(got.flatMap((p) => (p ? [p.frames[0].source] : [])), () => this.built && this.machine === machine && mine === this.peeked);
  }
  private failed(e: unknown): void {
    if (e instanceof ApiError && e.code === "no_tries") {
      this.machine.sync();
      this.updateBuyBtn();
      return;
    }
    if (e instanceof ApiError && e.code === "reels_off") return this.closed();
    if (e instanceof ApiError && e.code === "nothing_to_win") return this.machine.sleep();
    console.error(e);
    noticeError(e);
  }
  /** The app is before the player again: the numbers and what waits for him are read, and whether the reels are still open to him. */
  private async returned(): Promise<void> {
    if (document.hidden) return;
    this.machine.wake();
    if ((await reelsReturn(() => this.machine.busy)) === "off") return this.closed();
    this.machine.sync();
    this.updateBuyBtn();
  }
  /** The reels were closed meanwhile: he is told so, and stands on the home again. */
  private closed(): void {
    if (!this.built || top()?.id !== ID || navBusy()) return;
    notice("alert", t("reels.closed"));
    back();
  }
  /** The red page stands over the reels (it takes Back itself); resolves with what is his. A scene that went meanwhile never hears. */
  private page: SaleOver | null = null;
  private async pageOf(show: ReelsPlay, covered: () => void): Promise<{ taken: number; sold: boolean }> {
    // The page unloads its sheets on close. Detach the films before that can happen.
    this.peeked++;
    this.peekDemo = false;
    this.peekUrls.fill("");
    this.machine.stage.peekTease.setPieces([]);
    const shop = shopOf(show), page = (this.page = openSaleOver(this.root, shop, this.machine.stage.way, covered)), taken = await page.bought, sold = !!shop.gift?.sold;
    // (closed without a choice, a won video waits on the server: it is here again at his next way in)
    if (show.video && (sold || shop.taken().length)) reelsChosen();
    if (taken !== null && this.built && this.page === page) void this.renewPeeks(page.released);
    return taken === null ? new Promise<never>(() => undefined) : { taken, sold };
  }

  // ---- every frame ----
  private quiet = (): boolean => this.machine.quiet && !this.machine.stage.board.moving && quietFor(0);
  private show(i: number, on: boolean): void {
    if (this.seen[i] !== on) this.ground[i].visible = this.seen[i] = on;
  }
  private frame = (dt: number): void => {
    const { stage } = this.machine;
    // counted in frames after the rules close, not under «КАК ИГРАТЬ»: prevents bring() from ambushing the first tap on «Играть» / «Крутить»
    if (this.intro === "done" && this.rested < LATER.rest && (this.rested += dt / 1000) >= LATER.rest) this.hurry?.();
    // The theatre has landed. Only the rules animate until the sheet closes.
    if (this.intro !== "open") this.machine.step(dt);
    if (!this.machine.busy) this.art = NONE;
    if (this.made) coolLater(SHOWS_ART, this.art, LATER.idle);
    coolLater(DEMO_SHEETS, this.inDemo ? DEMO_SHEETS : NONE, LATER.idle);
    this.rules();
    this.still();
    this.show(0, !this.narrow || !stage.roofed);
    this.show(1, !this.narrow || !stage.floored);
    if (this.asked && top()?.id !== ID) {
      this.asked = false;
      this.deaf = performance.now() + DEAF;
    }
    // Keep the rules on the graphics card through the transition.
    if (this.alone || navBusy()) return;
    this.alone = true;
    park(this.root, { sources: [...openPages(PAGES), ...reelsRulesSources(), ...this.buySources()] }); // frame-ok: once, in the first frame after the way in
  };
  /** for the checks (tests/) */
  private report(): Record<string, unknown> {
    const { stage } = this.machine;
    return {
      s: this.s, made: this.made, staged: this.staged, busy: this.machine.busy, quiet: this.machine.quiet, board: stage.board.says, playing: this.intro === "done", catch: stage.gears.on, storm: stage.wind.storms, big: stage.big.visible, coupon: stage.coupon.on, still: stage.reels.every((r) => r.still),
      grid: [0, 1, 2, 3].map((r) => stage.reels.map((c) => c.row(r).id)), counter: stage.counter.value, sparks: stage.sparks.count, stars: stage.desk.stars, tickets: stage.desk.tickets, wallet: getWallet().stars, buyBtn: !!this.buyBtn?.visible || stage.desk.demoArch.visible, demoBanner: this.demoBanner(), spinMode: this.machine.spinMode, resultMode: this.machine.resultMode, nextAction: this.nextAction(),
    };
  }
}

let scene: Reels | null = null;
/** While the home rests (screens/atRest.ts): the list of the pictures comes and the lights are painted. No picture is fetched for a player who may never open the slot. */
export function reelsAtRest(): void {
  void addLazyBundles().catch(() => undefined);
  aheadAtRest((q) => void q.push(...paints()));
}
/** Into the slot from the home (its scene is a piece of the page of its own, fetched at the first visit). */
export async function goReels(): Promise<void> {
  if (!scene) register((scene = new Reels()));
  await go(ID);
}
