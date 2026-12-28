// Every screen of the game a player can see, each with the way to it. One list for all who need them: the layout check on
// every window (any-screen.spec.ts, which also takes the pictures) and the long words in every language (lengths.spec.ts).
// A screen is reached from a fresh page by the demo's own switches and taps, as a player does it, and it stands still in
// front of the caller; a `moment` is a screen caught in motion: the clock is stopped on it.
import { expect, type Page } from "@playwright/test";
import { cardUp, nightSpot, open, probe, settle, texts, type TextReport } from "./helpers";
import { MESSAGES, type Lang } from "./langs";
import { touch } from "../../src/design/tokens";

export type Group = "home" | "room" | "chest" | "sapper" | "pages";
/** how the page is opened: the language of the words and the rest of the address */
export interface How { lang: Lang; q: string }
export interface Screen {
  id: string;
  group: Group;
  /** opens the game and goes to the screen; the page's errors (the list grows while the page lives) */
  reach(page: Page, how?: How): Promise<string[]>;
  /** caught in motion with the clock stopped: it wants the real clock (the fast one of fast.ts jumps over the moment) */
  moment?: true;
  /** drawn by the page itself, before or without the game: there is no `__probe` on it */
  dom?: true;
}

interface Point { x: number; y: number }
interface Node { label?: string; visible: boolean; alpha: number; children: Node[]; getGlobalPosition(): Point; getBounds(): Point & { width: number; height: number } }
interface Hooks {
  spinShow: { camSettled: boolean; meterVisible: boolean; hands: boolean; asked: number };
  roomSpinShow: { made: boolean; camSettled: boolean; meterVisible: boolean; hands: boolean; asked: number };
  roomHub: Point;
  portalFrame: Point & { w: number; h: number; diving: boolean };
  sapper: { coach: { step: number } | null; busy: boolean; quiet: boolean; win: boolean; hats: Point[] };
  sale: { chests: Point[]; cross: Point; asking: boolean; buttons: Point[] };
  intro: { step: number; win: number; card: unknown; spot: (Point & { w: number; h: number }) | null };
}
declare const __probe: { texts(): TextReport[]; taps(): (Point & { label: string; w: number; h: number })[]; hook<N extends keyof Hooks>(name: N): Hooks[N] | undefined; busy(): boolean; stage(): Node; freeze(ms: number | null): void };

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const hook = <N extends keyof Hooks>(page: Page, name: N) => page.evaluate((n) => __probe.hook(n as N), name) as Promise<Hooks[N] | undefined>;
/** the words on the screen now */
const words = async (page: Page) => (await texts(page)).filter((t) => !t.off).map((t) => flat(t.text));
const click = (page: Page, at: Point) => page.mouse.click(at.x, at.y);

/** turns a scrolling page up until `at` gives a place on the screen (on a low window a part may lie under its lower edge) */
async function onScreen(page: Page, at: () => Promise<Point | null>, name: string): Promise<Point> {
  const { width, height } = page.viewportSize()!;
  let p = (await at())!;
  for (let i = 0; i < 8 && p.y > height; i++) {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, height / 2);
    await page.waitForTimeout(600);
    p = (await at())!;
  }
  expect(p.y, `${name} scrolled onto the screen`).toBeLessThanOrEqual(height);
  return p;
}
/** taps the middle of the first visible part called `label` */
async function press(page: Page, label: string): Promise<void> {
  const find = () => page.evaluate((name) => {
    const find = (n: Node): Node | null => {
      if (!n.visible) return null;
      if (n.label === name) return n;
      for (const c of n.children) { const r = find(c); if (r) return r; }
      return null;
    };
    const b = find(__probe.stage())?.getBounds();
    return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  }, label);
  // the home's parts come in one after another
  await expect.poll(async () => !!(await find()), { timeout: 30_000, message: `the part «${label}» on the screen` }).toBe(true);
  await click(page, await onScreen(page, find, `the part «${label}»`));
}
/** … and waits for what it brings */
async function tapPart(page: Page, label: string): Promise<void> {
  await press(page, label);
  await still(page, 1500);
}
/** the word under this key as it may be drawn (a small window has the short one, a hint is in capitals) */
// Match the game's capitalisation (ui/pixi/sticker.ts), including Turkish i → İ and ı → I.
const spelled = (lang: Lang, key: string): string[] => [MESSAGES[lang][key], MESSAGES[lang][`${key}.short`] ?? ""].filter(Boolean).map((s) => flat(s).toLocaleUpperCase(lang));
/** whether a text is that word */
const isWord = (lang: Lang, key: string): ((t: TextReport) => boolean) => {
  const same = spelled(lang, key);
  return (t) => same.includes(flat(t.text).toLocaleUpperCase(lang));
};
/** waits for a word by its key and taps it (the one on the top layer: a sheet may repeat a word of the page under it) */
async function tapWord(page: Page, lang: Lang, key: string): Promise<void> {
  const word = flat(MESSAGES[lang][key]), found = isWord(lang, key), at = async () => (await texts(page)).filter((t) => found(t) && !t.off).sort((a, b) => b.layer - a.layer).at(0);
  await expect.poll(async () => !!(await at()), { timeout: 30_000, message: `«${word}» (${key}) on the screen` }).toBe(true);
  await settle(page);
  const middle = async () => ((t) => (t ? { x: t.x + t.w / 2, y: t.y + t.h / 2 } : null))(await at());
  await click(page, await onScreen(page, middle, `«${word}» (${key})`));
}
/** Waits until the button with this word answers and taps the middle of what the window shows of it. For a button that stands at the edge of
 *  a low window: its letters are inside by a hair on one machine and past the edge on another (a line of the text over it more), and
 *  a player taps the part he sees. Where less of it is left than half of the smallest zone there is nothing to tap: the test fails. */
async function tapSeen(page: Page, lang: Lang, key: string): Promise<void> {
  const { width, height } = page.viewportSize()!, ends = spelled(lang, key).map((s) => `«${s}»`);
  const seen = async () => {
    const z = (await page.evaluate(() => __probe.taps())).find((t) => ends.some((e) => flat(t.label).toLocaleUpperCase(lang).endsWith(e)));
    if (!z) return null;
    const x = Math.max(0, z.x), y = Math.max(0, z.y), w = Math.min(width, z.x + z.w) - x, h = Math.min(height, z.y + z.h) - y;
    return Math.min(w, h) < touch.min / 2 ? null : { x: x + w / 2, y: y + h / 2 };
  };
  await expect.poll(async () => !!(await seen()), { timeout: 30_000, message: `the button ${ends[0]} (${key}) can be tapped on the screen` }).toBe(true);
  await settle(page);
  await click(page, (await seen())!);
}
/** waits until the sheet or the page with this title stands alone (the one before it has left); `over`: a sheet whose title may be
 *  the very word of the button under it, so only the word above the page counts */
async function shows(page: Page, lang: Lang, key: string, over = false): Promise<void> {
  const found = isWord(lang, key);
  await expect.poll(async () => (await texts(page)).some((t) => found(t) && (!over || t.layer > 0)), { timeout: 30_000, message: `«${flat(MESSAGES[lang][key])}» (${key}) on the screen` }).toBe(true);
  await page.waitForTimeout(1500);
  await settle(page);
}
const still = async (page: Page, ms: number): Promise<void> => {
  await page.waitForTimeout(ms);
  await settle(page);
};
/** a scene change is over */
const arrived = (page: Page) => page.waitForFunction(() => !__probe.busy(), null, { timeout: 30_000 });
/** the page scrolled to its end */
async function toEnd(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, height);
    await page.waitForTimeout(300);
  }
  await still(page, 1500);
}

/** stops the clock when the word has been on the screen for `ms` */
async function stopOn(page: Page, lang: Lang, key: string, ms: number): Promise<void> {
  await page.waitForFunction(([word, ms]) => {
    const w = window as unknown as { __since?: number }, on = __probe.texts().some((t) => t.text === word);
    w.__since = on ? w.__since ?? performance.now() : undefined;
    if (!w.__since || performance.now() - w.__since < ms) return false;
    __probe.freeze(performance.now());
    return true;
  }, [MESSAGES[lang][key], ms] as const, { timeout: 60_000 });
}

type Go = (page: Page, lang: Lang) => Promise<void>;
const RU: How = { lang: "ru", q: "q=low" };
/** A screen of the demo: `query` opens it, `go` walks on from the home. */
const at = (group: Group, id: string, query: string, go?: Go, moment?: true): Screen => ({
  id, group, moment,
  async reach(page, { lang, q } = RU) {
    const errors = await open(page, `${q}&lang=${lang}&${query}`);
    await go?.(page, lang);
    return errors;
  },
});

/** the home's wheel is tapped and the game on it is in (the home's tiles are gone) */
const toWheel: Go = async (page, lang) => {
  await tapPart(page, "wheel");
  const tile = flat(MESSAGES[lang]["home.superPrize"]);
  await expect.poll(async () => (await words(page)).includes(tile), { timeout: 30_000 }).toBe(false);
  await still(page, 2000);
};
/** the chests of a sale: the discount's window leads to them */
const toSale: Go = async (page, lang) => {
  await tapWord(page, lang, "win.saleOpen");
  await expect.poll(async () => !!(await hook(page, "sale")), { timeout: 30_000 }).toBe(true);
  await still(page, 3000);
};
/** one won video waits on the same page */
const toTrio: Go = async (page) => {
  await expect.poll(async () => (await hook(page, "sale"))?.buttons.length, { timeout: 30_000 }).toBeGreaterThan(1);
  await still(page, 4000);
};
/** its button `i` is pressed (`open`: after a look into a chest), and the page says `title` */
const trioDone = async (page: Page, lang: Lang, i: number, title: string, open = false): Promise<void> => {
  await toTrio(page, lang);
  if (open) {
    await click(page, (await hook(page, "sale"))!.chests[1]);
    await still(page, 1500);
  }
  await click(page, (await hook(page, "sale"))!.buttons[i]);
  await shows(page, lang, title);
  await still(page, 2500);
};
const toSapper: Go = async (page) => {
  await tapPart(page, "mines_sq");
  await expect.poll(async () => !!(await hook(page, "sapper")), { timeout: 30_000 }).toBe(true);
  await arrived(page);
  await still(page, 1200);
};
/** the hats of the field under `picks` are opened one after another */
const hats = async (page: Page, picks: number[]): Promise<void> => {
  for (const i of picks) {
    await click(page, (await hook(page, "sapper"))!.hats[i]);
    await page.waitForTimeout(200);
    await expect.poll(async () => ((s) => s.win || (!s.busy && s.quiet))((await hook(page, "sapper"))!), { timeout: 60_000 }).toBe(true);
  }
};
const toRoom: Go = async (page) => {
  await probe(page, "go", "room");
  await expect.poll(async () => !!(await hook(page, "roomHub")), { timeout: 30_000 }).toBe(true);
  await arrived(page);
  await still(page, 3000);
};
/** through the home's door, as a player goes */
const toDoor: Go = async (page) => click(page, await nightSpot(page));
const toStaking: Go = async (page, lang) => {
  await probe(page, "go", "staking");
  await shows(page, lang, "stake.introOk");
};
const toVault: Go = async (page, lang) => {
  await toStaking(page, lang);
  await tapWord(page, lang, "stake.introOk");
  await shows(page, lang, "stake.title");
};
const toProfile: Go = async (page, lang) => {
  await tapPart(page, "avatar");
  await shows(page, lang, "profile.title");
};
/** the shop, the pack of ten, how to pay for it (the pack's card is found by its count: the word of it is a picture's) */
const toPay: Go = async (page, lang) => {
  await tapPart(page, "triesChip");
  await shows(page, lang, "shop.title");
  const ten = async () => ((t) => (t ? { x: t.x + t.w / 2, y: t.y + t.h / 2 } : null))((await texts(page)).find((t) => !t.off && t.layer > 0 && /^[×x]\s?10$/.test(flat(t.text))));
  await expect.poll(async () => !!(await ten()), { timeout: 30_000, message: "the pack of ten in the shop" }).toBe(true);
  await click(page, await onScreen(page, ten, "the pack of ten"));
  await shows(page, lang, "sheets.payWith");
};
const tutorial = (n: number): Go => async (page, lang) => {
  const step = (k: number) => expect.poll(async () => ((h) => h?.step === k && h.win === 1 && !!h.card)(await hook(page, "intro")), { timeout: 30_000, message: `the tutorial's step ${k}` }).toBe(true);
  await expect.poll(async () => (await hook(page, "intro"))?.step, { timeout: 30_000 }).toBe(1);
  await settle(page);
  if (n === 0) return;
  for (let i = 0; i < 3; i++) {
    await press(page, "introArrow");
    await page.waitForTimeout(600);
  }
  if (n === 1) return still(page, 1500);
  await tapSeen(page, lang, "intro.go");
  await step(2);
  if (n > 2) {
    await tapWord(page, lang, "intro.next");
    await step(3);
  }
  if (n > 3) {
    await settle(page);
    const s = (await hook(page, "intro"))!.spot!, right = Math.min(page.viewportSize()!.width, s.x + s.w);
    await page.mouse.click((s.x + right) / 2, s.y + s.h / 2);
    await shows(page, lang, "intro.ok");
  }
  await still(page, 800);
};

/** A screen of the page itself, while the game is not there: its requests `path` are held (they never end) or lost; `up`: it is shown. */
const without = (id: string, path: string, held: boolean, address: string, up: (page: Page) => Promise<unknown>, moment?: true): Screen => ({
  id, group: "pages", dom: true, moment,
  async reach(page, { lang, q } = RU) {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(path, (r) => (held ? undefined : r.abort()));
    await page.goto(`index.html?${q}&lang=${lang}${address}`, { waitUntil: "commit" });
    await up(page);
    return errors;
  },
});

export const SCREENS: Screen[] = [
  at("home", "home", "bal=15"),
  at("home", "home-discount", "bal=15&disc=50"),
  at("home", "home-lower", "bal=15&gift=640", toEnd),
  at("home", "home-night", "keys=1&secret", async (page) => { await nightSpot(page); await settle(page); }),
  at("home", "wheel", "bal=15&tr=2", toWheel),
  at("home", "wheel-stars", "tr=0&free=0&bal=30", toWheel),
  // the wheel turns and the camera is in; the turbo's button comes right after that
  at("home", "wheel-spin", "tr=5&to=3", async (page, lang) => {
    await toWheel(page, lang);
    await press(page, "wheel");
    await page.waitForFunction(() => {
      const s = __probe.hook("spinShow")!;
      if (!s.asked || !s.camSettled) return false;
      __probe.freeze(performance.now());
      return true;
    }, null, { timeout: 60_000 });
  }, true),
  at("home", "wheel-turbo", "tr=5&to=3", async (page, lang) => {
    await toWheel(page, lang);
    await press(page, "wheel");
    await stopOn(page, lang, "wheel.press", 500);
  }, true),

  at("room", "room", "keys=2&secret", async (page) => { await toDoor(page, "ru"); await still(page, 8000); }),
  at("room", "room-spin", "keys=2&to=3", async (page, lang) => {
    await toRoom(page, lang);
    await click(page, (await hook(page, "roomHub"))!);
    // the turbo's button comes up from under the edge and is half there on its way: it has come when it is all there and stands where it stood a frame before
    await page.waitForFunction(() => {
      const w = window as unknown as { lastY?: number }, s = __probe.hook("roomSpinShow")!;
      const find = (n: Node): Node | undefined => (!n.visible ? undefined : n.label === "meter" ? n : n.children.map(find).find(Boolean));
      const m = s.asked && s.camSettled && s.meterVisible ? find(__probe.stage()) : undefined;
      const y = m?.alpha === 1 ? m.getGlobalPosition().y : undefined, stands = y !== undefined && y === w.lastY;
      w.lastY = y;
      if (stands) __probe.freeze(performance.now());
      return stands;
    }, null, { timeout: 60_000 });
  }, true),
  at("room", "room-rules", "keys=2", async (page, lang) => { await toRoom(page, lang); await tapPart(page, "help"); await shows(page, lang, "intro.next"); }),
  at("room", "room-rules-2", "keys=2", async (page, lang) => { await toRoom(page, lang); await tapPart(page, "help"); await tapWord(page, lang, "intro.next"); await still(page, 2000); }),
  at("room", "room-window", "wd=none&wdnew=1&keys=2&bal=600", async (page, lang) => { await probe(page, "go", "room"); await shows(page, lang, "wd.start"); }),
  at("room", "room-lure", "keys=0&secret", async (page, lang) => { await toDoor(page, lang); await shows(page, lang, "room.title", true); }),
  at("room", "room-no-key", "keys=0", async (page, lang) => {
    await page.evaluate(() => localStorage.removeItem("lbRoom.found"));
    await toDoor(page, lang);
    await shows(page, lang, "room.needKey", true);
  }),
  // the way in: the door has come up to the player and has not let them in yet
  at("room", "room-door", "keys=3&secret", async (page, lang) => {
    await toDoor(page, lang);
    await page.waitForFunction(() => {
      const f = __probe.hook("portalFrame"), w = window as unknown as { lastFrame?: string };
      const now = f && JSON.stringify([f.x, f.y, f.w, f.h].map(Math.round)), same = !!f && !f.diving && w.lastFrame === now;
      w.lastFrame = now;
      if (same) __probe.freeze(performance.now());
      return same;
    }, null, { timeout: 60_000 });
  }, true),

  ...([["video", 0], ["tries", 1], ["discount", 2], ["miss", 3]] as const).map(([id, n]) => at("chest", `win-${id}`, `show=${n}&free=0&tr=2`, (page) => still(page, 6000))),
  at("chest", "win-coupon", "show=2&coupon=1&free=0&tr=2", (page) => still(page, 6000)),
  at("chest", "win-stars", "keys=2&to=0", async (page, lang) => {
    await toRoom(page, lang);
    await click(page, (await hook(page, "roomHub"))!);
    await shows(page, lang, "win.starsTitle");
    await still(page, 3000);
  }),
  at("chest", "chest-closed", "keys=0&show=4", async (page, lang) => { await tapWord(page, lang, "win.open"); await shows(page, lang, "chest.tapToOpen"); }),
  at("chest", "deck", "keys=0&show=0&cards=3", async (page, lang) => {
    await tapWord(page, lang, "win.open");
    await expect.poll(async () => (await texts(page)).some((t) => /^1\s*\/\s*3$/.test(t.text)), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(2500);
  }),
  at("chest", "deck-summary", "keys=0&show=0&cards=3", async (page, lang) => {
    await tapWord(page, lang, "win.open");
    for (const key of ["deck.sell", "deck.keep", "deck.keep"]) {
      await cardUp(page);
      await tapWord(page, lang, key);
      await page.waitForTimeout(2500);
    }
    await still(page, 4000);
  }),
  at("chest", "trio", "trio=1", toTrio),
  at("chest", "trio-one", "trio=1", (page, lang) => trioDone(page, lang, 0, "trio.doneOne", true)),
  at("chest", "trio-all", "trio=1&tr=10", (page, lang) => trioDone(page, lang, 0, "trio.doneAll")),
  at("chest", "trio-sold", "trio=1&keys=0", (page, lang) => trioDone(page, lang, 1, "trio.doneKey")),
  at("chest", "sale", "show=2", toSale),
  at("chest", "sale-ask", "show=2", async (page, lang) => { await toSale(page, lang); await click(page, (await hook(page, "sale"))!.cross); await shows(page, lang, "sale.stay"); }),

  at("sapper", "sapper", "sapper=win", toSapper),
  at("sapper", "sapper-mid", "sapper=win", async (page, lang) => { await toSapper(page, lang); await hats(page, [4, 0, 8]); await still(page, 1500); }),
  at("sapper", "sapper-win", "sapper=win", async (page, lang) => { await toSapper(page, lang); await hats(page, [4, 0, 8, 2, 6]); await shows(page, lang, "win.open"); await still(page, 3000); }),
  at("sapper", "sapper-bomb", "sapper=0.3&tr=1&bal=30", async (page, lang) => { await toSapper(page, lang); await hats(page, [1, 5]); await still(page, 5000); }),
  at("sapper", "sapper-rules", "sapper=win&sapRules=1", async (page, lang) => { await toSapper(page, lang); await shows(page, lang, "sapper.rules.title"); }),
  at("sapper", "sapper-coach-1", "sapper=win&sapIntro=1", async (page, lang) => { await toSapper(page, lang); await tapWord(page, lang, "sapper.rules.go"); await still(page, 2500); }),
  at("sapper", "sapper-coach-2", "sapper=win&sapIntro=1", async (page, lang) => {
    await toSapper(page, lang);
    await tapWord(page, lang, "sapper.rules.go");
    await still(page, 2500);
    await click(page, (await hook(page, "sapper"))!.hats[4]);
    await expect.poll(async () => (await hook(page, "sapper"))!.coach?.step, { timeout: 30_000 }).toBe(2);
    await still(page, 900);
  }),
  at("sapper", "sapper-almost", "sapper=win&tr=0&free=0&bal=3", async (page, lang) => {
    await toSapper(page, lang);
    await click(page, (await hook(page, "sapper"))!.hats[4]);
    await shows(page, lang, "almost.noTries");
  }),

  at("pages", "shop", "bal=15&disc=50", async (page, lang) => { await tapPart(page, "triesChip"); await shows(page, lang, "shop.title"); }),
  // how to pay for a pack: the account covers it, it does not, and the page that asks once more before it is taken
  at("pages", "pay", "play=0&out=600", toPay),
  at("pages", "pay-short", "play=0&out=100", toPay),
  at("pages", "pay-sure", "play=0&out=600", async (page, lang) => { await toPay(page, lang); await tapWord(page, lang, "sheets.viaAccount"); await still(page, 2000); }),
  at("pages", "offer", "bal=15&disc=50", async (page, lang) => { await tapPart(page, "offer"); await shows(page, lang, "offer.title"); }),
  at("pages", "profile", "bal=15&disc=50", toProfile),
  at("pages", "profile-lower", "bal=15&disc=50", async (page, lang) => { await toProfile(page, lang); await toEnd(page); }),
  at("pages", "topup", "bal=15&disc=50&topup", async (page, lang) => { await toProfile(page, lang); await tapWord(page, lang, "profile.topup"); await shows(page, lang, "topup.title", true); }),
  at("pages", "topup-own", "bal=15&disc=50&topup", async (page, lang) => { await toProfile(page, lang); await tapWord(page, lang, "profile.topup"); await shows(page, lang, "topup.title", true); await tapWord(page, lang, "topup.own"); await still(page, 2500); }),
  ...([["none", "wd=none"], ["run", "wd=run&wdleft=14"], ["ready", "wd=ready"]] as const).map(([id, wd]) =>
    at("pages", `withdraw-${id}`, `${wd}&play=0&out=600`, async (page, lang) => { await probe(page, "go", "profile"); await tapWord(page, lang, "wd.title"); await shows(page, lang, "wd.title", true); })),
  // the terms are a page of their own, opened by the link under the button (its words are laid one by one: a tap on the first)
  at("pages", "withdraw-terms", "wd=run&wdleft=14&play=0&out=600", async (page, lang) => {
    await probe(page, "go", "profile");
    await tapWord(page, lang, "wd.title");
    await shows(page, lang, "wd.title", true);
    const link = flat(MESSAGES[lang]["wd.terms"]).split(" ")[0].toLocaleUpperCase(lang), at = async () => (await texts(page)).find((t) => t.layer > 0 && flat(t.text).toLocaleUpperCase(lang) === link);
    await expect.poll(async () => !!(await at()), { timeout: 30_000, message: `«${link}» under the button` }).toBe(true);
    await click(page, await onScreen(page, async () => ((t) => (t ? { x: t.x + t.w / 2, y: t.y + t.h / 2 } : null))(await at()), link));
    await still(page, 2500);
  }),
  ...([[3, "almost.noTries"], [22, "almost.title"]] as const).map(([bal, title]) =>
    at("pages", `almost-${bal}`, `tr=0&free=0&bal=${bal}`, async (page, lang) => { await tapPart(page, "wheel"); await shows(page, lang, title); })),
  at("pages", "streak", "streak=3", (page, lang) => shows(page, lang, "streak.take")),
  at("pages", "streak-coupon", "streak=4", (page, lang) => shows(page, lang, "streak.take")),
  at("pages", "prize-super", "gift=640", async (page) => { await tapPart(page, "superPrize"); await still(page, 2000); }),
  at("pages", "prize-full", "gift=640", async (page) => { await tapPart(page, "fullAccess"); await still(page, 2000); }),
  at("pages", "free-video", "open=video", (page) => still(page, 4000)),
  at("pages", "staking-intro", "bal=600", toStaking),
  at("pages", "staking", "bal=600", toVault),
  at("pages", "staking-idle", "stk=0&play=0&out=600", async (page, lang) => { await probe(page, "go", "staking"); await shows(page, lang, "stake.idleTitle"); }),
  at("pages", "staking-in", "stk=0&play=0&out=600", async (page, lang) => { await probe(page, "go", "staking"); await tapWord(page, lang, "stake.putStars"); await shows(page, lang, "stake.inTitle"); }),
  at("pages", "staking-out", "bal=600", async (page, lang) => { await toVault(page, lang); await tapWord(page, lang, "stake.back"); await shows(page, lang, "stake.outTitle"); }),
  ...["welcome", "welcome-end", "wheel", "tab", "door"].map((id, n) => at("pages", `intro-${id}`, "intro=1&keys=0", tutorial(n))),
  // the bulbs come on by the browser's own clock while the game is on its way: about a half of them
  without("loading", "**/assets/*.js", true, "&demo", (page) => page.waitForFunction(() => {
    const all = [...document.querySelectorAll("#lb-boot .b")], lit = all.filter((b) => getComputedStyle(b).opacity > "0.9");
    if (lit.length < all.length / 2) return false;
    for (const a of document.getAnimations()) a.pause();
    return true;
  }, null, { timeout: 60_000 }), true),
  without("loading-lost", "**/assets/*.js", false, "&demo", async (page) => { await page.waitForSelector("#lb-boot.stopped"); await page.waitForTimeout(3000); }),
  // signed in, so not the demo: the game asks the server, and there is none
  without("offline", "**/api/**", false, "#tgWebAppData=user", async (page) => { await page.waitForSelector(".dm-down", { timeout: 60_000 }); await page.waitForTimeout(3000); }),
];
export const screen = (id: string): Screen => SCREENS.find((s) => s.id === id)!;
