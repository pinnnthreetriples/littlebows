// THE OWNER'S EDITOR, opened from the profile's gear (services/owner.ts; it is in the owner's own file of the build). A screen
// of the game, drawn in Pixi as every other one (owner 2026-12-18): the game's backdrop, the back arrow, the «РЕДАКТОР» ribbon,
// the strip of tabs and under it the open tab, one tall page that scrolls (a drag with inertia, the mouse wheel). It lives in
// the app's one history (Telegram's Back and the browser's back return to the profile). It asks the server for everything each
// time it opens: 401 and 403 are «not the owner» (a card says so); anything else is the «no connection» screen with a retry.
import gsap from "gsap";
import { Container, Rectangle, type FederatedPointerEvent } from "pixi.js";
import { acquire, release } from "../core/assets";
import type { Layout } from "../core/layout";
import { onFrame, setIdle } from "../core/loop";
import { back, depth, go, popOverlay, pushOverlay, register, top, type Scene } from "../core/nav";
import { onCancel } from "../core/pointer";
import { scrolls } from "../core/probe";
import { layout, onLayout } from "../core/viewport";
import { editorLook } from "../design/parts/editor";
import { profileLook } from "../design/parts/profile";
import { ease } from "../design/tokens";
import { DEMO } from "../services/api";
import { admin, EDITOR_PATH, notOwner, ROOM_PATH, SET_PATH, useTransport, type EditorState, type RoomState } from "../services/admin";
import type { SetAnswer } from "../services/economySet";
import { untilUp } from "../ui/dom/down";
import { backArrow, ownArrow, type BackArrow } from "../ui/pixi/back";
import { Backdrop } from "../ui/pixi/backdrop";
import { plate } from "../ui/pixi/frames";
import { label } from "../ui/pixi/kit";
import { Ribbon } from "../ui/pixi/ribbon";
import { Sticker } from "../ui/pixi/sticker";
import { askSure } from "./editor/ask";
import { clear, segments, tk } from "./editor/kit";
import { buildMoney } from "./editor/money";
import { buildNewbies } from "./editor/newbies";
import type { Host, Tab } from "./editor/page";
import { buildPeeks } from "./editor/peeks";
import { closePeekStudio } from "./editor/peekStudio";
import { buildReels } from "./editor/reels";
import { buildRoom } from "./editor/room";
import { buildScreens } from "./editor/screens";
import { buildSettings } from "./editor/settings";
import { buildWheel } from "./editor/wheel";

const E = editorLook.px, L = profileLook.layout, M = profileLook.motion;

interface Data { room: RoomState; editor: EditorState; set: SetAnswer }
type TabId = "wheel" | "reels" | "room" | "newbies" | "settings" | "money" | "peeks" | "screens";
/** two strips: the games and their chances, then the rest */
const TABS: { id: TabId; text: string }[][] = [
  [{ id: "wheel", text: "editor.tabWheel" }, { id: "reels", text: "editor.tabReels" }, { id: "room", text: "editor.tabRoom" }, { id: "newbies", text: "editor.tabNewbies" }],
  [{ id: "settings", text: "editor.tabSettings" }, { id: "money", text: "editor.tabMoney" }, { id: "peeks", text: "editor.tabPeeks" }, { id: "screens", text: "editor.tabScreens" }],
];

const GUARD = "editor-unsaved";

class Editor implements Scene {
  id = "editor";
  root = new Container({ label: "editor" });
  private bd!: Backdrop;
  private page = ((c: Container) => (scrolls(c), c))(new Container({ label: "page" }));
  private col = new Container({ label: "column" });
  private head = new Container({ label: "header" });
  private strip = new Container({ label: "tabs" });
  private body = new Container({ label: "body" });
  private backBtn: BackArrow | null = null;
  private ribbon!: Ribbon;
  private ribbonWrap = new Container({ label: "ribbonWrap" });
  private built = false;
  private L!: Layout;
  private cw = 0;
  /** the tabs opened in this visit (each is built when first opened and keeps its unsaved changes), and the one shown */
  private made: Partial<Record<TabId, Tab>> = {};
  private at: TabId = "wheel";
  private data: Data | null = null;
  private get tab(): Tab | null {
    return this.made[this.at] ?? null;
  }
  /** an entry of the history that stands over the screen while something is not saved: Back then asks first */
  private guarded = false;
  /** this visit: a later answer of the server for an earlier one is dropped */
  private visit = 0;
  private stops: (() => void)[] = [];
  private tl: gsap.core.Timeline | null = null;
  /** resolves when the editor is left */
  private closed: (() => void) | null = null;
  // scrolling (as the profile's page)
  private scroll = 0;
  private target: number | null = null;
  private vel = 0;
  private dragging = false;
  /** what waits for the finger to be lifted */
  private waiting = new Set<() => void>();
  private moved = false;
  private dragY = 0;
  private dragScroll = 0;
  private lastY = 0;
  private lastT = 0;
  private stopCancel: (() => void) | null = null;

  /** the tab it opens on, and where the list of screens was left: the owner goes through it one by one */
  private first: TabId = "wheel";
  private listAt = 0;

  /** Opens the screen; resolves when it is left. */
  open(first: TabId): Promise<void> {
    this.first = first;
    return new Promise((done) => {
      this.closed = done;
      void go(this.id);
    });
  }

  async prepare(): Promise<void> {
    await acquire("home", "editor");
    if (!this.built) this.build();
  }

  private build(): void {
    this.built = true;
    this.bd = new Backdrop();
    // opened over an empty game it is the first in the history: Telegram shows no Back there, and the arrow is the one way out
    const way = () => !this.moved && this.exit(true);
    this.backBtn = depth() > 1 ? ownArrow(way) : backArrow(way);
    this.ribbon = new Ribbon(tk("editor.title"), "legend", L.ribbon.scale);
    this.ribbonWrap.addChild(this.ribbon);
    this.head.addChild(...(this.backBtn ? [this.backBtn] : []), this.ribbonWrap);
    this.strip.y = E.tabsY;
    this.body.y = E.bodyY;
    this.col.addChild(this.head, this.strip, this.body);
    this.page.addChild(this.col);
    this.root.addChild(this.bd, this.page);
    this.root.eventMode = "static";
    this.root.on("pointerdown", this.down);
    this.root.on("globalpointermove", this.move);
    this.root.on("pointerup", this.up);
    this.root.on("pointerupoutside", this.up);
    this.stops.push(onLayout((l) => this.place(l)));
    this.place(layout());
  }

  /** the way out: a step back in the history, or (opened over an empty game, with nothing under it) just the end */
  private exit(pressed = false): void {
    if (depth() > 1) back(false, pressed);
    else this.leave();
  }

  // ------------------------------------------------------------------ layout
  private place(l: Layout): void {
    this.L = l;
    const cw = (this.cw = l.column.w);
    this.col.position.set(l.column.x, l.safe.top);
    this.bd.resize(l.width, l.height);
    this.root.hitArea = new Rectangle(0, 0, l.width, l.height);
    this.head.y = L.topPad;
    this.backBtn?.position.set(l.rtl ? cw - L.back.x : L.back.x, L.back.y);
    if (this.backBtn) this.backBtn.arrow.scale.x = l.rtl ? -1 : 1;
    // a narrow column: the ribbon is smaller, clear of the arrow and the gear
    const rk = Math.min(L.ribbon.scale, (cw - 2 * L.ribbon.free) / L.ribbon.w);
    this.ribbon.scale.set(rk);
    this.ribbonWrap.position.set(cw / 2 - (L.ribbon.w * rk) / 2, L.ribbon.top - L.topPad);
    if (this.tab) this.tabs();
    for (const t of Object.values(this.made)) t.setW(cw);
  }

  private get maxScroll(): number {
    const h = E.bodyY + (this.tab?.h ?? 0) + E.bottomPad + (this.L?.safe.top ?? 0) + (this.L?.safe.bottom ?? 0);
    return Math.max(0, h - (this.L?.height ?? 0));
  }

  /** the strips of tabs */
  private tabs(): void {
    clear(this.strip);
    TABS.forEach((row, i) => {
      const s = segments(this.cw, E.seg.h, row.map((x) => ({ id: x.id, text: tk(x.text) })), this.at, (id) => void (!this.moved && this.pick(id)), E.seg.h + E.gap);
      s.root.y = i * (E.seg.h + E.gap);
      this.strip.addChild(s.root);
    });
  }

  /** shows a tab from the page's top; it is built when first opened: its lines are not on the first screen */
  private pick(id: TabId): void {
    const d = this.data;
    // the list of screens needs nothing of the server: what the others show is asked for with the first of them
    if (!d && id !== "screens") return void this.load(id);
    const host: Host = { moved: () => this.moved, held: (fn) => this.dragging && !!this.waiting.add(fn), changed: () => this.changed(), mayLeave: () => this.mayLeave(), reload: () => void this.load(this.at), show: (y, h) => this.show(y, h) };
    const build: Record<TabId, () => Tab> = {
      wheel: () => buildWheel(d!.editor.pool, this.cw, host),
      reels: () => buildReels(this.cw, host),
      room: () => buildRoom(d!.room, this.cw, host),
      newbies: () => buildNewbies(d!.editor.scenarios, this.cw, host),
      settings: () => buildSettings(d!.editor, d!.set, this.cw, host),
      money: () => buildMoney(this.cw, host),
      peeks: () => buildPeeks(this.cw, host),
      screens: () => buildScreens(this.cw, host),
    };
    if (this.at === "screens") this.listAt = this.scroll;
    this.at = id;
    this.made[id]?.shown?.();
    const now = (this.made[id] ??= build[id]());
    if (!now.root.parent) this.body.addChild(now.root);
    for (const t of Object.values(this.made)) t.root.visible = t === now;
    // the strip is drawn again after the tap on it is over
    queueMicrotask(() => this.tabs());
    this.scroll = id === "screens" ? this.clamp(this.listAt) : 0;
    this.target = null;
    this.vel = 0;
    gsap.fromTo(now.root, { alpha: 0 }, { alpha: 1, duration: M.cards.duration, ease: ease.out });
  }

  /** a tab changed: the page may have become shorter, and Back asks first while something is not saved */
  private changed(): void {
    this.scroll = this.clamp(this.scroll);
    const dirty = Object.values(this.made).some((t) => t.dirty());
    if (dirty === this.guarded) return;
    this.guarded = dirty;
    if (dirty) pushOverlay("modal", GUARD, this.asked);
    else popOverlay(GUARD);
  }
  /** Back with unsaved changes (it has taken the guard off the history): the owner stays, or leaves without them */
  private asked = (): void => {
    this.guarded = false;
    void this.ask().then((leave) => {
      if (top()?.id !== this.id) return;
      if (!leave) return this.changed();
      this.drop();
      this.exit();
    });
  };
  private ask = (): Promise<boolean> => askSure({ title: tk("editor.askLeaveTitle"), text: tk("editor.askLeaveText"), no: tk("editor.stay"), yes: tk("editor.leave") });
  /** the same question before the list of screens takes him away (leaving takes the tabs apart) */
  private mayLeave = async (): Promise<boolean> => !this.guarded || this.ask();
  /** takes the tabs apart, with what was not saved in them */
  private drop(): void {
    if (this.guarded) popOverlay(GUARD);
    this.guarded = false;
    this.made = {};
    this.data = null;
    clear(this.body);
    clear(this.strip);
  }

  /** a line in the middle of the page: «loading» */
  private say(text: string): void {
    clear(this.body);
    const l = label(text, "text", { align: "center" });
    l.position.set(this.cw / 2, E.loadingY);
    this.body.addChild(l);
  }

  /** «only for the owner» */
  private lock(): void {
    clear(this.body);
    const K = E.lock, w = this.cw;
    const title = new Sticker({ text: tk("editor.lockTitle"), role: "head", fit: w - 2 * E.pad });
    title.position.set(w / 2, K.titleY);
    const text = label(tk("editor.lockText"), "text", { align: "center", wrap: w - 2 * E.pad });
    text.position.set(w / 2, K.textY);
    this.body.addChild(plate(w, K.h, E.card), title, text);
  }

  private async load(at: TabId): Promise<void> {
    const visit = ++this.visit;
    this.drop();
    this.at = at;
    this.say(tk("net.loading"));
    // the answers are asked for at once; the owner who is not the owner gets the card
    const data = await untilUp(async (): Promise<Data | "lock"> => {
      try {
        const [room, editor, set] = await Promise.all([admin<RoomState>("GET", ROOM_PATH), admin<EditorState>("GET", EDITOR_PATH), admin<SetAnswer>("GET", SET_PATH)]);
        return { room, editor, set };
      } catch (e) {
        if (notOwner(e)) return "lock";
        throw e;
      }
    });
    if (visit !== this.visit || top()?.id !== this.id) return;
    if (data === "lock") return this.lock();
    clear(this.body);
    this.data = data;
    this.pick(at);
  }

  /** scrolls just enough to bring a piece of the tab into view */
  private show(y: number, h: number): void {
    const from = this.L.safe.top + E.bodyY + y, view = this.L.height - this.L.safe.bottom;
    if (from - this.scroll < 0) this.target = this.clamp(from - E.gap);
    else if (from + h - this.scroll > view) this.target = this.clamp(Math.min(from - E.gap, from + h + E.gap - view));
  }

  // ------------------------------------------------------------------ scrolling
  private down = (e: FederatedPointerEvent): void => {
    this.dragging = true;
    this.moved = false;
    this.stopCancel?.();
    // the browser took the finger away: the page stays where it is, without a fling
    this.stopCancel = onCancel(e.pointerId, () => {
      this.vel = 0;
      this.up();
    });
    this.target = null;
    this.vel = 0;
    this.dragY = this.lastY = e.global.y;
    this.dragScroll = this.scroll;
    this.lastT = performance.now();
  };
  private move = (e: FederatedPointerEvent): void => {
    if (!this.dragging) return;
    const dy = e.global.y - this.dragY;
    if (!this.moved && Math.abs(dy) > M.scroll.slop) this.moved = true;
    if (!this.moved) return;
    this.scroll = this.clamp(this.dragScroll - dy);
    const now = performance.now(), dt = Math.max(1, now - this.lastT) / 1000;
    const v = (this.lastY - e.global.y) / dt;
    this.vel = this.vel * M.scroll.velSmooth + v * (1 - M.scroll.velSmooth);
    this.lastY = e.global.y;
    this.lastT = now;
  };
  private up = (): void => {
    this.dragging = false;
    const now = [...this.waiting];
    this.waiting.clear();
    for (const fn of now) queueMicrotask(fn); // after the tap this lift may be
  };
  private wheel = (e: WheelEvent): void => {
    // nothing is open over the screen (the guard of unsaved changes is not a window)
    const over = top()?.id;
    if (over !== this.id && over !== GUARD) return;
    const unit = e.deltaMode === 1 ? M.scroll.unit.line : M.scroll.unit.px;
    this.target = this.clamp((this.target ?? this.scroll) + e.deltaY * unit);
    this.vel = 0;
  };
  private clamp = (v: number): number => Math.min(this.maxScroll, Math.max(0, v));

  private frame = (dtMs: number, now: number): void => {
    const dt = dtMs / 1000, t = now / 1000;
    this.bd.update(t);
    if (this.target !== null && !this.dragging) {
      this.scroll += (this.target - this.scroll) * (1 - Math.exp(-dt * M.scroll.follow));
      if (Math.abs(this.target - this.scroll) < 1) {
        this.scroll = this.target;
        this.target = null;
      }
    } else if (!this.dragging && Math.abs(this.vel) > M.scroll.minVel) {
      this.scroll = this.clamp(this.scroll + this.vel * dt);
      this.vel *= Math.exp(-dt * M.scroll.decay);
      if (this.scroll <= 0 || this.scroll >= this.maxScroll) this.vel = 0;
    }
    this.scroll = this.clamp(this.scroll);
    this.page.y = -Math.round(this.scroll);
    this.ribbon.update(t);
  };

  // ------------------------------------------------------------------ life
  /** the page stands: its ambient loops at 30 frames a second (core/loop.ts) */
  private quiet = (): boolean => !this.dragging && this.target === null && Math.abs(this.vel) <= M.scroll.minVel;

  enter(): void {
    this.ribbon.setText(tk("editor.title"));
    this.stops.push(onFrame(this.frame), setIdle(this.quiet));
    window.addEventListener("wheel", this.wheel, { passive: true });
    this.stops.push(() => window.removeEventListener("wheel", this.wheel));
    this.scroll = 0;
    this.target = null;
    this.vel = 0;
    this.tl?.kill();
    const tl = (this.tl = gsap.timeline());
    this.head.children.forEach((c, i) => tl.from(c, { y: c.y + M.head.dy, alpha: 0, duration: M.head.duration, ease: ease.pop }, i * M.head.stagger));
    this.pick(this.first);
  }

  leave(): void {
    closePeekStudio();
    this.visit++;
    if (this.at === "screens") this.listAt = this.scroll;
    this.drop();
    // keep what build() subscribed (layout); drop the per-visit stops
    for (const s of this.stops.splice(1)) s();
    this.tl?.kill();
    release("home", "editor");
    this.closed?.();
    this.closed = null;
  }
}

let scene: Editor | null = null;

/** Opens the editor (`at`: on that tab); resolves when it is closed. */
export async function openEditor(at: TabId = "wheel"): Promise<void> {
  // the bot's build has no demo: the mode test lets the build leave the demo's chunk out
  if (import.meta.env.MODE !== "bot" && DEMO) useTransport((await import("./editor/demo")).demoCall);
  if (!scene) register((scene = new Editor()));
  return scene.open(at);
}
