// The tab «ЭКРАНЫ» (owner 2026-12-23: «видеть все состояния экранов, иметь полный контроль и быстро перемещаться»): who looks at the
// game (the owner's practice, always a newcomer), and under it every state of every screen, a button each. A tap turns the practice
// on, puts a made-up player with the numbers of that state on the screen (services/shots.ts) and goes straight there; the crown at
// the screen's edge (crown.ts) brings the list back. Nothing of it reaches the server.
import { Container } from "pixi.js";
import { acquire } from "../../core/assets";
import { layers } from "../../core/app";
import { back, go, jump, ready, register } from "../../core/nav";
import { layout } from "../../core/viewport";
import { prizeOf, samePrize, type Prize } from "../../design/catalog";
import { editorLook } from "../../design/parts/editor";
import { stage, type HomeStage } from "../../scenes/stage";
import { alwaysNewcomer, getRoom, getSectors, getWallet, inPractice, methods, pretending, setAlwaysNewcomer, setPractice, setPretend, type Pretend } from "../../services/game";
import { reloadNow } from "../../services/reload";
import { loadSamples, samplesPage, takeSamples } from "../../services/samples";
import { sapperEnds } from "../../services/sapper";
import { daysLeft, DECK_VIDEOS, NEXT_WEEK, SALE_PERCENT, SPARE, WEEK, WHO, wonInRoom } from "../../services/shots";
import { peekDown, type DownKind } from "../../ui/dom/down";
import { notice, noticeError } from "../../ui/notice";
import { plate } from "../../ui/pixi/frames";
import { screenHit } from "../../ui/pixi/hit";
import { label, pressable } from "../../ui/pixi/kit";
import { openAlmost, openFreeVideo, openNoKey, openOffer, openPrize, openRoomLure, openShop, openStreak, openTelegramOnly, openTopup } from "../sheets";
import { giftName, giftOn, giftPic } from "../sheets/streakGift";
import { onCrown, tapCrown } from "./crown";
import { noteBlock, textButton, tk, type Block, type Control } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";

const E = editorLook.px, S = E.shots;

interface Shot { id: string; text: string; open: () => Promise<void> }

/** the state opened last: its button is lit when the owner comes back for the next one */
let last: string | null = null;
let going = false;

const failed = (e: unknown): void => {
  console.error(e);
  noticeError(e);
};
/** Switching the mode waits for a real request still on its way: a long wait is said, not left looking stuck. */
function waited<T>(p: Promise<T>): Promise<T> {
  const said = setTimeout(() => notice("wait", tk("editor.slow")), E.slowMs);
  return p.finally(() => clearTimeout(said));
}
/** Puts the player on the screen and goes to the scene; false: there is no game under the editor (an empty wheel stopped it). */
async function arrive(who: Pretend | null, scene: string): Promise<boolean> {
  // no home was built: the editor stands over an empty game
  if (stage.home) {
    await waited(setPretend(who));
    if (await jump(scene, { staged: true })) return true;
  }
  notice("alert", tk("editor.shNoGame"));
  return false;
}
/** A state of the home; `then` goes on by itself: a window is closed by the owner, whenever he likes. */
const home = (who: Pretend | null, then?: (h: HomeStage) => unknown) => async (): Promise<void> => {
  if (!(await arrive(who, "home")) || !then || !stage.home) return;
  void Promise.resolve(then(stage.home)).catch(failed);
};
/** a window over the home whose main button leads to the wheel */
const toWheel = (open: () => Promise<unknown>) => async (h: HomeStage): Promise<void> => void ((await open()) === true && (await h.play()));
const room = (who: Pretend, then?: () => unknown) => async (): Promise<void> => {
  if ((await arrive(who, "room")) && then) void Promise.resolve(then()).catch(failed);
};
const sapper = (who: Pretend, end: "win" | "bomb" | null) => async (): Promise<void> => {
  (await import("../../scenes/sapper")).addSapper();
  sapperEnds(end);
  await arrive(who, "sapper");
};
/** The list of the previews as a page of the game: without the owner's tools (they change the real ones) and the hidden ones. */
async function previews(): Promise<void> {
  const [{ samplesScene }] = await Promise.all([import("../samples"), waited(loadSamples())]);
  takeSamples({ samples: samplesPage().samples.filter((s) => s.visible !== false), admin: false, game: true });
  const page = samplesScene(), dom = page.dom!;
  // it lies over the canvas: the crown's taps and the arrow's are taken here
  dom.addEventListener("click", (e) => {
    const arrow = (e.target as Element).closest(".dm-back"), sign = onCrown(e.clientX, e.clientY);
    if (!arrow && !sign) return;
    e.stopPropagation();
    if (sign) tapCrown();
    else back();
  }, true);
  register({
    ...page,
    async prepare() {
      await page.prepare?.();
      // the covers leave the crown its strip of the screen
      dom.querySelector<HTMLElement>(".sm-list")!.style.paddingInline = `${E.crown.shown + E.gap}px`;
    },
    enter() {
      page.enter();
      // the head goes with its page, not over the scene that comes after it
      const head = layers.flight.getChildByLabel("pageHead");
      if (head) page.root!.addChild(head);
    },
    leave() {
      page.leave();
      dom.remove();
    },
  });
  await arrive(WHO.tries, page.id);
}
const profile = (who: Pretend) => async (): Promise<void> => void (await arrive(who, "profile"));
const down = (kind: DownKind) => home(null, () => peekDown(kind));
/** The window's code comes first: late, it would open over the list the owner has gone back to. */
const withdraw = (who: Pretend, festive = false) => async (): Promise<void> => {
  const { openWithdraw } = await import("../sheets/withdraw");
  await home(who, () => openWithdraw({ festive }))();
};
const roomRules = async (): Promise<void> => {
  const { openRoomRules } = await import("../sheets/roomRules");
  await room(WHO.key, () => openRoomRules())();
};
const streak = (ask: string, who: Pretend = WHO.tries) => home(who, (h) => toWheel(() => openStreak(ask, h.land))(h));

/** The first key: its own scene over the home, then the room, where the window of the withdrawal opens. */
async function firstKey(): Promise<void> {
  const l = layout();
  await Promise.all([acquire("room", "home", undefined, true), acquire("night", "home"), acquire("portal", "home")]);
  void ready("room", { portal: true });
  const way = await (await import("../../fx/firstKey")).enterFirstKey(l, { x: l.width / 2, y: l.height / 2 }, () => undefined);
  try {
    await go("room", { portal: true }, way);
  } finally {
    way.cancel();
  }
}

/** what a prize is called on its button */
function prizeText(p: Prize): string {
  if (p.kind === "video") return tk("editor.amtVideos", { n: p.n });
  if (p.kind === "ticket") return tk("editor.amtTries", { n: p.n });
  if (p.kind === "discount") return tk(p.coupon ? "editor.amtCoupon" : "editor.amtDiscount", { n: p.n });
  return tk("editor.kindEmpty");
}
/** The wheel's own prizes, each once, then the kinds it does not have now. */
function wheelPrizes(): Prize[] {
  const out: Prize[] = [], same = (a: Prize, b: Prize): boolean => samePrize(a, b) && !a.coupon === !b.coupon;
  for (const { prize } of getSectors()) if (!out.some((p) => same(p, prize))) out.push(prize);
  const has = new Set(out.map((p) => `${p.kind}${!!p.coupon}`));
  for (const p of SPARE.map(prizeOf)) if (!has.has(`${p.kind}${!!p.coupon}`)) out.push(p);
  return out;
}
/** The room's prizes, each once, from the smallest. */
const roomPrizes = (): { n: number; at: number }[] =>
  getRoom().map((p, at) => ({ n: p.n, at })).filter((p, i, all) => all.findIndex((x) => x.n === p.n) === i).sort((a, b) => a.n - b.n);

/** Every state, group by group, in the order a player meets them. */
function groups(): { title: string; hint?: string; shots: Shot[] }[] {
  const shot = (id: string, text: string, open: () => Promise<void>): Shot => ({ id, text: tk(text), open });
  return [
    { title: "editor.shHome", shots: [
      shot("home.new", "editor.shNewcomer", home(WHO.newcomer)),
      shot("home.tries", "editor.shTries", home(WHO.tries)),
      shot("home.paid", "editor.shPaid", home(WHO.paid)),
      shot("home.empty", "editor.shEmpty", home(WHO.empty)),
      shot("home.offer", "editor.shOffer", home(WHO.discount)),
      shot("home.wheel", "editor.shWheel", home(WHO.tries, (h) => h.play())),
      shot("home.door", "editor.shDoor", home(WHO.tries, (h) => h.door())),
      shot("home.doorKey", "editor.shDoorKey", home(WHO.key, (h) => h.door())),
      shot("home.save", "editor.shGiftsSave", home(WHO.giftSave, (h) => h.gifts())),
      shot("home.ready", "editor.shGiftsReady", home(WHO.giftReady, (h) => h.gifts())),
      shot("home.taken", "editor.shGiftsTaken", home(WHO.giftTaken, (h) => h.gifts())),
    ] },
    { title: "editor.shLessons", shots: [
      shot("lesson.home", "editor.shLessonHome", home(WHO.newcomer, (h) => h.lesson())),
      shot("lesson.room", "editor.shLessonRoom", room(WHO.firstKey)),
      shot("lesson.sapper", "editor.shLessonSapper", sapper(WHO.newcomer, "win")),
    ] },
    { title: "editor.shWins", shots: wheelPrizes().map((p) => ({ id: `win.${p.kind}.${p.n}.${!!p.coupon}`, text: prizeText(p), open: home(WHO.tries, (h) => h.win(p)) })) },
    { title: "editor.shChests", shots: [
      shot("chests.three", "editor.shThree", home(WHO.rich, (h) => h.deck(prizeOf({ videos: 1 })))),
      shot("chests.poor", "editor.shThreePoor", home(WHO.empty, (h) => h.deck(prizeOf({ videos: 1 })))),
      shot("chests.deck", "editor.shDeck", home(WHO.key, (h) => h.deck(prizeOf({ videos: DECK_VIDEOS })))),
      shot("chests.sale", "editor.shSale", home(WHO.rich, (h) => h.deck(prizeOf({ discount: SALE_PERCENT })))),
      shot("chests.rest", "editor.shSaleRest", home(WHO.rich, (h) => h.deck({ ...prizeOf({ discount: SALE_PERCENT }), had: [1] }))),
      shot("chests.key", "editor.shFirstKey", home(WHO.firstKey, firstKey)),
    ] },
    { title: "editor.shWindows", shots: [
      shot("win.shop", "editor.shShop", home(WHO.empty, () => openShop())),
      // with one way to pay the game asks nothing
      ...(methods().length > 1 ? [shot("win.pay", "editor.shPayWays", home(WHO.empty, () => openShop({ ways: true })))] : []),
      shot("win.topup", "editor.shTopup", home(WHO.empty, () => openTopup())),
      shot("win.own", "editor.shOwnSum", home(WHO.empty, () => openTopup(0, true))),
      shot("win.need", "editor.shNeed", home(WHO.empty, () => openTopup(getWallet().price))),
      shot("win.almost", "editor.shAlmost", home(WHO.empty, () => openAlmost(getWallet().price))),
      shot("win.key", "editor.shNoKey", home(WHO.tries, () => openNoKey())),
      shot("win.lure", "editor.shLure", home(WHO.tries, toWheel(openRoomLure))),
      shot("win.offer", "editor.shOfferWin", home(WHO.discount, openOffer)),
      shot("win.free", "editor.shFree", home(WHO.tries, toWheel(openFreeVideo))),
      shot("win.super.save", "editor.shSuperSave", home(WHO.giftSave, toWheel(() => openPrize("super")))),
      shot("win.super.ready", "editor.shSuperReady", home(WHO.giftReady, toWheel(() => openPrize("super")))),
      shot("win.super.taken", "editor.shSuperTaken", home(WHO.giftTaken, toWheel(() => openPrize("super")))),
      shot("win.full.save", "editor.shFullSave", home(WHO.giftSave, toWheel(() => openPrize("full")))),
      shot("win.full.ready", "editor.shFullReady", home(WHO.giftReady, toWheel(() => openPrize("full")))),
      shot("win.full.taken", "editor.shFullTaken", home(WHO.giftTaken, toWheel(() => openPrize("full")))),
      shot("win.tg.spin", "editor.shTgSpin", home(WHO.tries, () => openTelegramOnly("spin"))),
      shot("win.tg.room", "editor.shTgRoom", home(WHO.tries, () => openTelegramOnly("room"))),
      shot("win.tg.wallet", "editor.shTgWallet", home(WHO.tries, () => openTelegramOnly("wallet"))),
    ] },
    { title: "editor.shWithdraw", shots: [
      shot("wd.none", "editor.shWdNone", withdraw(WHO.wdNone)),
      { id: "wd.run", text: tk("editor.shWdRun", { n: daysLeft() }), open: withdraw(WHO.wdRun) },
      shot("wd.last", "editor.shWdLast", withdraw(WHO.wdLast)),
      shot("wd.festive", "editor.shWdFestive", withdraw(WHO.wdReady, true)),
      shot("wd.ready", "editor.shWdReady", withdraw(WHO.wdReady)),
      shot("wd.short", "editor.shWdShort", withdraw(WHO.wdShort)),
      shot("wd.deposit", "editor.shWdDeposit", withdraw(WHO.wdDeposit)),
      shot("wd.wager", "editor.shWdWager", withdraw(WHO.wdWager)),
    ] },
    { title: "editor.shRoom", shots: [
      shot("room.key", "editor.shRoomKey", room(WHO.key)),
      shot("room.none", "editor.shRoomNone", room(WHO.roomEmpty)),
      shot("room.opens", "editor.shRoomOpens", room(WHO.roomOpens)),
      shot("room.rules", "editor.shRules", roomRules),
      ...roomPrizes().map(({ n, at }) => ({ id: `room.${n}`, text: tk("editor.shRoomWin", { n }), open: room(wonInRoom(n), () => stage.room?.win(at)) })),
    ] },
    { title: "editor.shSapper", shots: [
      shot("sapper.any", "editor.shSapperAny", sapper(WHO.tries, null)),
      shot("sapper.none", "editor.shSapperNone", sapper(WHO.empty, null)),
      shot("sapper.win", "editor.shSapperWin", sapper(WHO.tries, "win")),
      shot("sapper.bomb", "editor.shSapperBomb", sapper(WHO.tries, "bomb")),
    ] },
    { title: "editor.shProfile", hint: "editor.hintProfile", shots: [
      shot("profile.full", "editor.shProfileFull", profile(WHO.wdRun)),
      shot("profile.empty", "editor.shProfileEmpty", profile(WHO.newcomer)),
    ] },
    { title: "editor.shPreviews", hint: "editor.hintPreviews", shots: [shot("previews", "editor.shPreviewsList", previews)] },
    { title: "editor.shDown", hint: "editor.hintDown", shots: [
      shot("down.net", "editor.shDownNet", down("net")),
      shot("down.empty", "editor.shDownEmpty", down("empty")),
      shot("down.off", "editor.shDownOff", down("off")),
      shot("down.auth", "editor.shDownAuth", down("auth")),
      shot("down.boot", "editor.shDownBoot", down("boot")),
      shot("down.load", "editor.shLoading", async () => reloadNow()),
    ] },
  ];
}
/** «ДНИ ПОДРЯД» beside its seven days: the states between them. The last three are drawn but no player gets them yet. */
const DAYS_MORE: { id: string; text: string; open: () => Promise<void> }[] = [
  { id: "day.next", text: "editor.shDayNext", open: streak(String(NEXT_WEEK)) },
  { id: "day.bigger", text: "editor.shDayBigger", open: streak("4:bigger", WHO.discount) },
];
const DAYS_UNSEEN: typeof DAYS_MORE = [
  { id: "day.play", text: "editor.shDayPlay", open: streak("3:play") },
  { id: "day.lost", text: "editor.shDayLost", open: streak("lost") },
  { id: "day.start", text: "editor.shDayStart", open: streak("start") },
];

/** buttons one after another, on as many lines as they need */
function flow(w: number, items: Control[]): Block {
  const root = new Container({ label: "flow" }), h = E.act.rmH;
  let x = 0, y = 0;
  for (const b of items) {
    if (x > 0 && x + b.w > w) {
      x = 0;
      y += h + E.gap;
    }
    b.position.set(x + b.w / 2, y + h / 2);
    root.addChild(b);
    x += b.w + E.gap;
  }
  return { root, h: y + h };
}

export function buildScreens(width: number, host: Host): Tab {
  const all = groups();
  const page = new Page(width, host, draw);

  async function open(s: Shot): Promise<void> {
    if (going) return;
    going = true;
    if (!(await host.mayLeave())) return void (going = false);
    last = s.id;
    page.busy(true);
    sapperEnds(null);
    try {
      await s.open();
    } catch (e) {
      failed(e);
    } finally {
      going = false;
      // still on the editor (there was no game to go to): the list answers again
      if (!page.root.destroyed) {
        page.busy(false);
        page.render();
      }
    }
  }
  /** a state's button: plain letters on a small plate, so that two or three stand on a line */
  function chip(s: Shot): Control {
    const c = new Container({ label: s.id }) as Control, h = E.act.rmH, on = s.id === last;
    const word = label(s.text, on ? "hot" : "row", { align: "center" });
    c.w = Math.ceil(word.textWidth) + 2 * E.pad;
    const back = plate(c.w, h, on ? S.on : S.plate), hit = { x: -c.w / 2, y: -h / 2, w: c.w, h };
    back.anchor.set(0.5);
    c.addChild(back, word);
    pressable(c, page.tap(() => void open(s)), { hit });
    screenHit(c, hit, { x: E.gap / 2, y: E.gap / 2 });
    return c;
  }
  const chips = (list: readonly Shot[]): Control[] => list.map(chip);

  /** a day of the week: its number, the gift, what it is */
  function day(d: number, w: number): Container {
    const D = S.day, g = giftOn(d), id = `day.${d}`, c = new Container({ label: id });
    const art = giftPic(g, D.pic), num = label(tk("editor.shDay", { n: d }), "row", { align: "center" });
    const name = label(giftName(g), "line", { align: "center", wrap: w - 2 * D.pad });
    num.position.set(0, D.numY - D.h / 2);
    art.position.set(0, D.picY - D.h / 2);
    name.position.set(0, D.nameY - D.h / 2);
    const back = plate(w, D.h, last === id ? S.on : S.plate);
    back.anchor.set(0.5);
    c.addChild(back, num, art, name);
    pressable(c, page.tap(() => void open({ id, text: "", open: streak(String(d)) })), { hit: { x: -w / 2, y: -D.h / 2, w, h: D.h } });
    return c;
  }
  /** the week, as many days a line as have their room */
  function week(rw: number): Block {
    const D = S.day, root = new Container({ label: "week" });
    const perRow = Math.min(D.perRow, Math.floor((rw + E.gap) / (D.minW + E.gap))), w = (rw - (perRow - 1) * E.gap) / perRow;
    WEEK.forEach((d, i) => {
      const row = Math.floor(i / perRow), c = day(d, w);
      c.position.set((i % perRow) * (w + E.gap) + w / 2, row * (D.h + E.gap) + D.h / 2);
      root.addChild(c);
    });
    const lines = Math.ceil(WEEK.length / perRow);
    return { root, h: lines * D.h + (lines - 1) * E.gap };
  }

  const again = (said?: string) => (): void => {
    if (said) notice("done", tk(said));
    if (!page.root.destroyed) page.render();
  };
  /** a switch of the mode: the list takes no taps until it is done */
  const flip = (p: Promise<void>, said: string): void => {
    last = null;
    page.busy(true);
    void waited(p).finally(() => page.busy(false)).then(again(said));
  };
  function draw(col: Column): void {
    page.group(col, tk("editor.shWho"), (c, rw) => {
      page.toggle(c, rw, {
        id: "practice", title: tk("editor.setPractice"), hint: tk("editor.hintPractice"), value: inPractice(),
        set: (on) => flip(setPractice(on), on ? "editor.practiceOn" : "editor.practiceOff"),
      });
      page.toggle(c, rw, {
        id: "newbie", title: tk("editor.setNewbie"), hint: tk("editor.hintNewbie"), value: alwaysNewcomer(),
        set: (on) => flip(setAlwaysNewcomer(on), on ? "editor.newbieOn" : "editor.newbieOff"),
      });
      if (last && pretending()) {
        c.space(E.gap);
        c.put(flow(rw, [textButton(tk("editor.shMine"), "cap", page.tap(() => {
          last = null;
          // «always a newcomer» would put him back at once
          void setAlwaysNewcomer(false).then(again("editor.shMineDone"));
        }), { rowH: E.act.rmH + E.gap })]));
      }
    }, { hint: tk("editor.hintScreens") });
    // the home, then the days in a row, then the rest
    all.forEach((g, i) => {
      page.group(col, tk(g.title), (c, rw) => void c.put(flow(rw, chips(g.shots))), { hint: g.hint && tk(g.hint) });
      if (i) return;
      page.group(col, tk("editor.shDays"), (c, rw) => {
        c.put(week(rw));
        c.space(E.gap);
        c.put(flow(rw, chips(DAYS_MORE.map((s) => ({ ...s, text: tk(s.text) })))));
        c.space(E.gap);
        c.put(noteBlock(rw, tk("editor.shUnseen")));
        c.put(flow(rw, chips(DAYS_UNSEEN.map((s) => ({ ...s, text: tk(s.text) })))));
      }, { hint: tk("editor.hintDaysRow") });
    });
  }

  page.render();
  return page;
}
