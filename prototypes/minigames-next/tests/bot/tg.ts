// The world around the bot build in the tests: a fake Telegram.WebApp (installed before the page's own scripts),
// the server's answers (page.route; the bodies copy what src/shop_bot/services/games/view.py and webapp/api*.py
// really return: contract.spec.ts holds /api/state and /api/play to the real ones), and small helpers to watch what
// the page asks and shows. The contract: the side-session note "bot-build-contract.md" (C6).
import { expect, type BrowserContext, type Page, type Request, type Route } from "@playwright/test";
import { less } from "../e2e/fast";
import type { TextReport } from "../e2e/helpers";
import type { ServerGifts, ServerPack } from "../../src/services/api";
import { reelsClosed, reelsGears, reelsList, reelsSpin, refusal } from "./reels";

export type InvoiceOutcome = "paid" | "pending" | "failed" | "cancelled";
export interface TgOptions {
  /** Telegram client version (Telegram.WebApp.version) */
  version?: string;
  /** what openInvoice reports; null = the client has no openInvoice at all */
  invoice?: InvoiceOutcome | null;
  /** how old initData's auth_date is, in seconds */
  authAge?: number;
  /** setHeaderColor throws on a hex colour, as Telegram clients before 6.9 do (only keys like "bg_color" pass) */
  throwOnHexHeader?: boolean;
  /** leave the first-visit tutorial's «done» flag unset (a newcomer); every other test opens the game as someone who saw it */
  intro?: boolean;
  /** Telegram.WebApp.platform (default "android") */
  platform?: string;
  /** the client opens the page over the whole screen when asked: what it then keeps for the phone's bar and its own buttons */
  fullscreen?: { safe: number; content: number };
  /** the player's first name in initDataUnsafe (default "Test"); null: Telegram gives none */
  firstName?: string | null;
  /** the game's clock waits through a frame over 250 ms, as it does for a player (see fakeTelegram): for a test of what each frame shows */
  playersClock?: boolean;
}

/** The query and hash the page is opened with: every move to /next/ must keep both. */
export const QUERY = "?tgWebAppStartParam=bottest";
export const HASH = "#tgWebAppVersion=8.0&tgWebAppPlatform=android";
export const INVOICE_URL = "https://t.me/$bottest-invoice";
/** the number of that invoice: the state's `settled` has it once it is paid and given */
export const BILL = 77;

/** Runs in the page before any of its scripts. Serialised by Playwright: no outer names. */
function fakeTelegram(o: { version: string; invoice: string | null; authDate: number; throwOnHexHeader: boolean; firstName: string | null; intro: boolean; platform: string; fullscreen: { safe: number; content: number } | null; playersClock: boolean }): void {
  const w = window as unknown as Record<string, unknown>;
  // The game's animations keep the wall clock however slow the drawing is. For a player a frame over 250 ms is a hiccup
  // and the game's clock waits for it (core/loop.ts, lagSmoothing). Without a GPU (CI) every frame can be that long:
  // there a spin took many times longer on a slightly slower machine, and the waits of the checks ran out.
  if (!o.playersClock) w.__gsapHook = (g: { ticker: { lagSmoothing(threshold: number): void } }) => {
    g.ticker.lagSmoothing(0);
    g.ticker.lagSmoothing = () => {};
  };
  if (!o.intro && !sessionStorage.getItem("lbTestSeen")) {
    // once per tab: a test that reloads keeps what the page itself stored
    sessionStorage.setItem("lbTestSeen", "1");
    localStorage.setItem("lbIntro.done", "1");
    // «Сапёр»'s first-game lesson too: its second step waits for «ПОНЯТНО» and takes the taps on the other hats, so a test
    // that is not about it raced it (it lost on the slower CI machine)
    localStorage.setItem("lbSapperIntro.done", "1");
  }
  const calls: unknown[][] = [];
  w.__tgCalls = calls;
  (globalThis as Record<string, unknown>).__lbProbe = true;
  const rec = (name: string, ...a: unknown[]) => void calls.push([name, ...a]);
  const fn = (name: string) => (...a: unknown[]) => rec(name, ...a);
  const cmp = (a: string, b: string) => {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
  };
  // Telegram's Back, as the game has left it: what a press does, null while it is hidden
  let pressed: (() => void) | null = null, there = false;
  w.__tgBack = () => (there && pressed ? (pressed(), true) : false);
  const webApp: Record<string, unknown> = {
    initData: `query_id=AA&user=%7B%22id%22%3A1%7D&auth_date=${o.authDate}&hash=x`,
    initDataUnsafe: { user: { id: 1, language_code: "ru", ...(o.firstName === null ? {} : { first_name: o.firstName }) }, auth_date: o.authDate },
    version: o.version,
    platform: o.platform,
    colorScheme: "dark",
    viewportHeight: innerHeight,
    viewportStableHeight: innerHeight,
    isExpanded: true,
    safeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    isVersionAtLeast: (v: string) => cmp(o.version, v) >= 0,
    ready: () => {
      rec("ready");
      // when it first came: with the loading screen's scene in the page, not as the very first thing
      w.__tgReadyAt ??= { scene: !!document.querySelector("#lb-boot .pic"), call: calls.length };
    },
    expand: fn("expand"),
    isFullscreen: false,
    requestFullscreen: () => {
      rec("requestFullscreen");
      if (!o.fullscreen) return;
      webApp.isFullscreen = true;
      webApp.safeAreaInset = { top: o.fullscreen.safe, bottom: 0, left: 0, right: 0 };
      webApp.contentSafeAreaInset = { top: o.fullscreen.content, bottom: 0, left: 0, right: 0 };
    },
    setHeaderColor: (c: string) => {
      rec("setHeaderColor", c);
      if (o.throwOnHexHeader && /^#/.test(c)) throw new Error("WebAppHeaderColorKeyInvalid");
    },
    setBackgroundColor: fn("setBackgroundColor"),
    setBottomBarColor: fn("setBottomBarColor"),
    disableVerticalSwipes: fn("disableVerticalSwipes"),
    lockOrientation: fn("lockOrientation"),
    unlockOrientation: fn("unlockOrientation"),
    enableClosingConfirmation: fn("enableClosingConfirmation"),
    onEvent: fn("onEvent"),
    offEvent: fn("offEvent"),
    openTelegramLink: fn("openTelegramLink"),
    openLink: fn("openLink"),
    close: fn("close"),
    BackButton: {
      show: () => (rec("BackButton.show"), void (there = true)),
      hide: () => (rec("BackButton.hide"), void (there = false)),
      onClick: (f: () => void) => (rec("BackButton.onClick"), void (pressed = f)),
      offClick: () => (rec("BackButton.offClick"), void (pressed = null)),
    },
    HapticFeedback: { impactOccurred: fn("impactOccurred"), notificationOccurred: fn("notificationOccurred"), selectionChanged: fn("selectionChanged") },
  };
  if (o.invoice !== null) {
    webApp.openInvoice = (url: string, cb?: (s: string) => void) => {
      rec("openInvoice", url);
      setTimeout(() => cb?.(o.invoice as string), 300);
    };
  }
  w.Telegram = { WebApp: webApp };
  // what the page says in its short messages (src/ui/notice.ts puts the words into [role=status] too) and what the CSP refused
  const toasts: string[] = [];
  w.__toasts = toasts;
  const csp: string[] = [];
  w.__csp = csp;
  addEventListener("securitypolicyviolation", (e) => csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  new MutationObserver(() => {
    const t = document.querySelector("#ui > [role=status]")?.textContent ?? "";
    if (t && toasts[toasts.length - 1] !== t) toasts.push(t);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** The browser's frames, counted in the page. On CI's software GL the drawing can stall for seconds while the page's
 *  script still answers at once; nothing moves then, so two looks a moment apart that see no frame between them prove
 *  nothing about «holding still» (a tap made then lands where a sliding row or a hat will be, not where it is). */
function countFrames(): void {
  let n = 0;
  const tick = (): void => void (n++, requestAnimationFrame(tick));
  requestAnimationFrame(tick);
  (window as unknown as { __frames: () => number }).__frames = () => n;
}
/** Frames drawn between two looks for them to count as «still» (one may be the frame already under way). */
const FRAMES_APART = 2;

/** The returned call stops the game's own frames for `ms`, as a slow machine does; its timers, the server's answers and `countFrames`
 *  go on; `on` says whether they still stand. Asked for before the page opens. A race that only a slow CI machine showed is caught by it at a chosen moment. */
export async function holdable(page: Page): Promise<((ms: number) => Promise<void>) & { on(): Promise<boolean> }> {
  await spare(page); // its frames come first: what is held here is what is left of them
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let until = 0;
    Object.assign(window, { __hold: (ms: number) => void (until = performance.now() + ms), __held: () => performance.now() < until });
    window.requestAnimationFrame = (cb) => raf(function wait(t) {
      if (cb.name !== "tick" && performance.now() < until) raf(wait);
      else cb(t);
    });
  });
  type Held = { __hold(ms: number): void; __held(): boolean };
  return Object.assign((ms: number) => page.evaluate((d) => (window as unknown as Held).__hold(d), ms), { on: () => page.evaluate(() => (window as unknown as Held).__held()) });
}

/** Runs in the page before any of its scripts: at most one frame in `gap` ms, for everything that asks for frames. Every fifth lasts
 *  three times longer: what comes between two frames of a slow phone (an answer, a tap, two steps of an animation at once) comes
 *  here too. Two real bugs were found that way on CI, whose every frame was that long (2026-12-24). */
function fewerFrames(gap: number): void {
  const raf = window.requestAnimationFrame.bind(window), asked = new Map<number, FrameRequestCallback>();
  let id = 0, waits = false, n = 0, next = 0;
  const run = (t: number): void => {
    const now = [...asked];
    waits = false;
    next = t + (++n % 5 ? gap : 3 * gap);
    for (const [i, cb] of now) {
      if (!asked.delete(i)) continue; // taken back by one before it
      try {
        cb(t);
      } catch (e) {
        reportError(e);
      }
    }
  };
  window.requestAnimationFrame = (cb) => {
    asked.set(++id, cb);
    if (!waits) {
      waits = true;
      const left = next - performance.now();
      if (left > 8) setTimeout(() => raf(run), left - 8);
      else raf(run);
    }
    return id;
  };
  window.cancelAnimationFrame = (i) => void asked.delete(i);
}

/** Runs in the page before any of its scripts: the loading screen's picture keeps its place, its bulbs and all their animations and is
 *  only not painted. Its bulbs twinkle 60 times a second, and painting them by software was a third of what a start costs. */
function unpainted(): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("#lb-boot .pic { visibility: hidden }");
  document.adoptedStyleSheets.push(sheet);
}

/** Runs in the page before any of its scripts: the calls that draw do not reach the graphics card until a picture is asked for. The game
 *  does all of its work for every frame (the scene, the layout, the lists of what to draw, the textures, the shaders); only the canvas
 *  nobody looks at stays empty. Drawing by software, and above all making the machine code for it at every start, was a third of what a
 *  test costs. A picture drawn once into a texture and kept would be missing then: the game has none (`scrap` of src/core/ahead.ts is
 *  seen by nobody). */
function unseen(): void {
  const gl = (globalThis as { WebGL2RenderingContext?: { prototype: WebGL2RenderingContext } }).WebGL2RenderingContext?.prototype;
  if (!gl) return;
  let seen = false;
  for (const name of ["clear", "drawArrays", "drawArraysInstanced", "drawElements", "drawElementsInstanced", "drawRangeElements"] as const) {
    const real = gl[name] as (...a: number[]) => void;
    (gl as unknown as Record<string, unknown>)[name] = function (this: WebGL2RenderingContext, ...a: number[]) {
      if (seen) real.apply(this, a);
    };
  }
  (window as unknown as Unseen).__draw = () => void (seen = true);
}
type Unseen = { __draw?: () => void };
/** Every picture taken of the pages of this context, the one of a failed test too, is of a game that is drawn: from there on it draws
 *  all. But for the one Playwright takes of every page as its context closes, and throws away when the test has passed. */
function drawnForPictures(ctx: BrowserContext): void {
  const close = ctx.close.bind(ctx);
  let closing = false;
  ctx.close = (o) => ((closing = true), close(o));
  const hook = (page: Page): void => {
    const take = page.screenshot.bind(page);
    page.screenshot = async (o) => {
      if (!closing)
        await page.evaluate(async () => {
          (window as unknown as Unseen).__draw?.();
          // two frames of the game, or a second of a page that has none
          await Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 1000))]);
        }).catch(() => undefined); // a page that is gone or stuck: the picture is of what there is
      return take(o);
    };
  };
  ctx.pages().forEach(hook);
  ctx.on("page", hook);
}

/** What a machine without a graphics card is spared, once for a context: most of the pixels (PW_DRAW) and, but for the tests that
 *  need every frame (`allFrames`), the frames over PW_FPS a second, the loading screen's picture, the game's own and what is in its
 *  picture files (tests/unit/pictures.test.ts unpacks each of them). */
const spared = new WeakSet<BrowserContext>();
async function spare(page: Page, everyFrame = false, drawn = false): Promise<void> {
  const ctx = page.context(), fps = Number(process.env.PW_FPS) || 0;
  if (spared.has(ctx)) return;
  spared.add(ctx);
  await less(ctx);
  if (!fps || drawn) return;
  if (!everyFrame) await ctx.addInitScript(fewerFrames, 1000 / fps);
  await ctx.addInitScript(unpainted);
  await ctx.addInitScript(unseen);
  // unpacking its 57 pictures was a fifth of what a start costs: tests/bot/serve.mjs gives even ones of the same sizes
  await ctx.addCookies([{ name: "pictures", value: "blank", domain: "127.0.0.1", path: "/" }]);
  drawnForPictures(ctx);
}
/** The pages of this context make as many frames as the machine can: for a test that measures them or looks at each one for something
 *  short. `drawn` false: for a test that only counts what the game asks of the graphics card. All of it is asked, nothing is drawn, and
 *  there are many more frames to count in. Awaited before anything else, the counter too (tests/perf/recorder.ts): put in later, it
 *  stands before `unseen` and gets every call. */
export async function allFrames(page: Page, drawn = true): Promise<void> {
  if (spared.has(page.context())) throw new Error("allFrames comes before installTelegram and mockServer: the pages of this context are held to fewer frames already");
  await spare(page, true, drawn);
}

/** Installs the fake Telegram (and the probe switch) for the next page load, and stubs Telegram's own script. */
export async function installTelegram(page: Page, opts: TgOptions = {}): Promise<void> {
  await spare(page);
  await page.addInitScript(countFrames);
  const authDate = Math.floor(Date.now() / 1000) - (opts.authAge ?? 0);
  await page.addInitScript(fakeTelegram, { version: opts.version ?? "8.0", invoice: opts.invoice === undefined ? "paid" : opts.invoice, authDate, throwOnHexHeader: !!opts.throwOnHexHeader, intro: !!opts.intro, platform: opts.platform ?? "android", fullscreen: opts.fullscreen ?? null, firstName: opts.firstName === undefined ? "Test" : opts.firstName, playersClock: !!opts.playersClock });
  // the real telegram-web-app.js would replace the fake (and is a request off the test machine)
  await page.route("https://telegram.org/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
}

/** A plain browser: no Telegram around the page (the web version, the login link). */
export async function installBrowser(page: Page): Promise<void> {
  await spare(page);
  await page.addInitScript(countFrames);
  await page.addInitScript(() => {
    Object.assign(globalThis, { __lbProbe: true, __tgCalls: [], __toasts: [] });
    localStorage.setItem("lbIntro.done", "1");
    localStorage.setItem("lbSapperIntro.done", "1");
  });
  await page.route("https://telegram.org/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
}

// ---- the server's answers ----
const sector = (index: number, videos: number, rarity: number, chance: number) => ({
  index, videos, tries: 0, discount: 0, coupon: false, name: `${videos} видео`, price_cents: videos * 100, chance, rarity, prize_ids: [index + 1],
});
const WEIGHTS = [30, 20, 15, 10, 8, 6, 4, 2];
const SECTORS = WEIGHTS.map((w, i) => sector(i, i + 1, Math.floor(i / 2), w / 95));
const TIER = { id: 1, level: 1, title: "Обычный", prizes: SECTORS.map(({ index, prize_ids: _ids, ...p }) => ({ id: index + 1, ...p })), sectors: SECTORS };
/** what the hats of «Сапёр» can show: 3 videos, 2 tries, 20 %, the bomb's «Пусто» */
const HATS = [{ ...sector(0, 3, 1, 0.3) }, { ...sector(1, 0, 0, 0.3), tries: 2 }, { ...sector(2, 0, 1, 0.2), discount: 20 }, sector(3, 0, 0, 0.2)];
// a copy for every state: a test puts prizes of its own into it, and the next test of the same worker used to get them
const game = (id: number, kind: string, title: string) => ({ id, kind, title, free_available: true, free_resets_in: 39954, tiers: [structuredClone(TIER)] });

/** The packs of tries as the server counts them (services/games/tries.py PACKS): `was_stars` is what as many single ones cost. */
const pack = (count: number, stars: number) => ({ count, cents: stars * 2, stars, was_stars: count * 25, wallet_stars: stars });
const PACKS: ServerPack[] = [pack(1, 25), pack(5, 115), pack(10, 220), pack(25, 525), pack(50, 1000), pack(100, 1800)];
/** The top-up of stars, closed on the server by default (its setting `game_topup_enabled`): the tests of it open it. */
export const TOPUP = { packs: [50, 100, 250, 500], min: 10, max: 10_000 };
/** Too few tries for the videos of the chests (webapp/api_room.py `_unpaid`). */
export const NO_TRIES = { error: "no_tries", message: "Не хватает попыток." };
/** The shop «ПОПЫТКИ» sells by a tap on a pack: this one is the words of the pack of ten. */
export const TEN = /^×\s?10$/;

/** GET /api/state as the server builds it: the wheel with one tier of 8 sectors, tries, keys, stars, the room's star
 * wheel; not the owner. */
export function stateBody(over: { /** «Барабаны» are open to the player, a prize of theirs waits; not given: closed, nothing waits */ reels?: boolean; reelsWaits?: boolean; tries?: number; stars?: number; keys?: number; free?: boolean; wheel?: "ok" | "none" | "empty"; admin?: boolean; sideGames?: "free" | "spent"; sapper?: boolean; offer?: Record<string, unknown> | null; name?: string; withdraw?: Record<string, unknown>; packs?: ServerPack[]; reports?: boolean; events?: boolean; gifts?: ServerGifts; wallet?: { play: number; out: number }; topup?: typeof TOPUP | null; /** tries are bought from the account of the stars too (the owner's switch, on by itself); not given: off, and a tap on a pack goes straight to Telegram's stars */ account?: boolean } = {}) {
  // the two accounts of the stars: all of them won, unless the test says otherwise; `stars` is always their sum
  const wallet = over.wallet ?? { play: 0, out: over.stars ?? 30 };
  // «Сапёр» is in the list only when the owner opened it (services/games/sapper.py); one free try a day is for all the games
  const games = [game(1, "wheel", "Колесо фортуны"), ...(over.sapper ? [{ ...game(3, "mines", "Сапёр"), tiers: [structuredClone({ ...TIER, id: 3, sectors: HATS })] }] : [])];
  games[0].free_available = over.free ?? true;
  // the free try of the games beside the wheel: there today (the default) or used up
  if (over.sideGames === "spent") games.slice(1).forEach((g) => (g.free_available = false));
  if (over.wheel === "none") games.shift();
  if (over.wheel === "empty") games[0].tiers = [];
  return {
    games,
    free_available: over.free ?? true, free_resets_in: 39954,
    tries: { balance: over.tries ?? 2, price_cents: 50, price_stars: 25, packs: over.packs ?? PACKS, methods: ["stars"], account: over.account ?? false },
    keys: over.keys ?? 1,
    stars: wallet.play + wallet.out,
    wallet,
    won_total: 0,
    room: { prizes: [100, 0, 5, 20, 2, 30, 10, 50].map((stars, i) => ({ id: i + 1, stars })) },
    spin_price: 25,
    topup: over.topup ?? null,
    reminder: { on: true, enabled: true },
    wins_feed: [] as unknown[],
    offer: over.offer ?? null,
    withdraw: over.withdraw ?? withdrawBody(),
    admin: over.admin ?? false,
    lang: "ru",
    name: over.name ?? "",
    reports: over.reports ?? false,
    events: over.events ?? false,
    reels: false, reels_preview: false, reels_waits: false, // «Барабаны» are closed to the players (webapp/api_reels.py)
    gifts: over.gifts ?? { spent: 0, items: [] },
    settled: [] as number[],
    ...(over.reels === undefined && over.reelsWaits === undefined ? {} : { reels: !!over.reels, reels_waits: !!over.reelsWaits }),
  };
}

/** POST /api/play (a wheel play with the deck): 3 videos on sector 2, held for the deck's choice; no price in stars. Fewer or more
 * videos (`over`) stand on the sector that shows them: another prize than its sector's reads as a wheel the owner has edited since, and
 * the quiet home starts the page over for it at its next look, 45 s after the start: a slow machine lost the page in the middle of a test. */
export function playBody(over: Record<string, unknown> = {}) {
  const shows = SECTORS.findIndex((x) => x.videos === over.videos), at = shows < 0 ? 2 : shows;
  return {
    play_id: 41, prize_id: at + 1, order_id: 17, game_id: 1, tier_id: 1, videos: 3, won_tries: 0, discount: 0, coupon: false,
    product_name: "3 видео", price_cents: 300, price_stars: 0, free: true, tries: 2, rarity: 1, params: { segment: at }, sector: at,
    streak_bonus: 0, streak_days: 0, streak_gift: null, stars_balance: 30, keys: 1, gifts_spent: 0, held: true,
    cards: [1, 2, 3].map((id) => ({ id, name: `Видео №${id}`, peek: null })), offer: null,
    ...over,
  };
}

/** The withdrawal of stars in /api/state and the answers of /api/room/enter, /api/withdraw: no window by default. */
export function withdrawBody(over: Record<string, unknown> = {}) {
  return { state: "none", left: 0, days: 21, min: 100, available: 0, ask: false, need_deposit: false, wager_left: 0, pending: 0, ...over };
}

/** POST /api/room/spin: the key paid sector 6 (10 stars). */
export const roomSpinBody = { spin_id: 1, prize_id: 7, index: 6, stars: 10, keys: 0, stars_balance: 40, withdraw: withdrawBody(), opened_now: false };
/** What middleware.api_guard answers to a bad or missing initData. */
export const UNAUTHORIZED = { error: "unauthorized", message: "Откройте игры из бота." };
/** The cooldown of services/throttle.py (a Notice: HTTP 400, error "notice"). */
export const TOO_OFTEN = { error: "notice", message: "Слишком часто. Подождите пару секунд и нажмите ещё раз." };

export const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** The usual server (the owner's switch on): state, no last play, an empty history, plays, the room. A test overrides
 * one endpoint by routing it again AFTER this (Playwright asks the newest route first). */
export async function mockServer(page: Page, state: ReturnType<typeof stateBody> = stateBody()): Promise<void> {
  // the player has been in the room: its «?» does not open by itself (a test of the first entry takes the mark away)
  await page.addInitScript(() => localStorage.setItem("lbRoomIntro.done", "1"));
  await page.route("**/api/state", (r) => json(r, state));
  await page.route("**/api/plays/last", (r) => json(r, null));
  await page.route("**/api/wallet/history**", (r) => json(r, { items: [], next: null }));
  // the player has no Telegram photo: the server's answer then (webapp/photo.py); the home asks for it at the start
  await page.route("**/api/photo", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/play", (r) => json(r, playBody({ keys: state.keys, gifts_spent: state.gifts.spent })));
  await page.route("**/api/play/shown", (r) => json(r, { ok: true }));
  await page.route("**/api/reels", (r) => json(r, state.reels ? reelsList() : reelsClosed()));
  await page.route("**/api/reels/spin", (r) => (state.reels ? json(r, reelsSpin({ gears: reelsGears({ used: (r.request().postDataJSON() as { caught?: number }).caught }) }, { keys: state.keys, stars_balance: state.stars, gifts_spent: state.gifts.spent })) : json(r, refusal("reels_off"), 409)));
  await page.route("**/api/room/spin", (r) => json(r, roomSpinBody));
  await page.route("**/api/room/enter", (r) => json(r, { withdraw: state.withdraw, opened_now: false }));
  await page.route("**/api/admin/**", (r) => json(r, { error: "forbidden", message: "Это доступно только администраторам." }, 403));
}

// ---- watching the page ----
export interface Hit { path: string; method: string; body: Record<string, unknown> | null; at: number }
/** Every request the page makes, in order (the API's with their JSON bodies). */
export function watch(page: Page): { all: Request[]; api: Hit[]; count(path: string): number; of(path: string): Hit[] } {
  const all: Request[] = [];
  const api: Hit[] = [];
  page.on("request", (r) => {
    all.push(r);
    const u = new URL(r.url());
    if (!u.pathname.startsWith("/api/")) return;
    let body: Record<string, unknown> | null = null;
    try {
      body = r.postDataJSON() as Record<string, unknown> | null;
    } catch {
      body = null;
    }
    api.push({ path: u.pathname, method: r.method(), body, at: Date.now() });
  });
  return { all, api, count: (p) => api.filter((h) => h.path === p).length, of: (p) => api.filter((h) => h.path === p) };
}

/** Errors of the page: thrown ones and console errors (failed loads are counted by the tests themselves). */
export function errors(page: Page): string[] {
  const out: string[] = [];
  page.on("pageerror", (e) => out.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && out.push(m.text()));
  return out;
}

/** Opens the game the way the bot's button does (/next/ + query + Telegram's hash). */
export async function openGame(page: Page): Promise<void> {
  await page.goto(`next/${QUERY}${HASH}`);
}

export const isReady = (page: Page) => page.evaluate(() => document.documentElement.classList.contains("ready"));
export const downShown = (page: Page) => page.locator(".dm-down").first();
/** Every request to /next/ from now on (the page reloading itself the way the bot opens it). */
export function entries(page: Page): string[] {
  const out: string[] = [];
  page.on("request", (r) => r.isNavigationRequest() && new URL(r.url()).pathname === "/next/" && out.push(r.url()));
  return out;
}
export const go = (page: Page, id: string) => page.evaluate((id) => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go(id), id);
export const tgCalls = (page: Page) => page.evaluate(() => (window as unknown as { __tgCalls: unknown[][] }).__tgCalls);
export const toasts = (page: Page) => page.evaluate(() => (window as unknown as { __toasts: string[] }).__toasts);
/** The plate of a short message (src/ui/notice.ts) on the screen now: its box, or null. */
export const noticeBox = (page: Page) =>
  page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { x: number; y: number; w: number; h: number } | null } }).__probe.hook("notice") ?? null);

/** A press on Telegram's own Back (the game draws no arrow and no cross inside Telegram); fails while Telegram does not show it. */
export async function tgBack(page: Page): Promise<void> {
  expect(await page.evaluate(() => (window as unknown as { __tgBack(): boolean }).__tgBack()), "Telegram shows its Back").toBe(true);
}
/** the game's own arrow and crosses that are on the screen now, by their labels */
export const ownWays = (page: Page): Promise<string[]> => page.evaluate(() => {
  interface Node { label?: string; visible: boolean; alpha: number; children?: Node[] }
  const found: string[] = [], walk = (n: Node): void => {
    if (!n.visible || !n.alpha) return;
    if (["back", "close", "sheetClose", "saleClose"].includes(n.label ?? "")) found.push(n.label!);
    n.children?.forEach(walk);
  };
  walk((window as unknown as { __probe: { stage(): Node } }).__probe.stage());
  return found;
});

/** Back to the home, one back at a time: each is taken only once no scene change runs (a back during one is dropped,
 *  core/nav.ts) and takes its entry at once; done when the home stands and its own entrance is over. No fixed waits: a
 *  slow machine only takes longer. */
export async function backHome(page: Page, timeout = 30_000): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    type Node = { label?: string; alpha: number; children: Node[] };
    const p = (window as unknown as { __probe: { depth(): number; busy(): boolean; back(): void; stage(): Node } }).__probe;
    if (p.depth() > 1 && !p.busy()) p.back();
    // out of the wheel's game the camera flies back with no change of scene: the home's tiles are out till it lands, and a look at
    // the texts before it starts finds them all standing
    const find = (n: Node): Node | undefined => (n.label === "mines_sq" ? n : n.children.map(find).find(Boolean));
    return p.depth() === 1 && !p.busy() && (find(p.stage())?.alpha ?? 1) === 1;
  }), { timeout, intervals: [250], message: "back to the home, one back at a time" }).toBe(true);
}

/** Waits for the home: html.ready, all its parts on the stage, then the texts stop moving. */
export async function home(page: Page): Promise<void> {
  // waited for in the page: one that starts over just then is no error, and a question asked from here would fail on the way
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60_000 });
  // the home's parts come in once the loading screen is off the page. As long a wait as the one above: on a starved machine both this
  // and the first texts took over 15 seconds (CI 2026-12-25, twice in a morning), and a second try took 16 and 22 for the whole test
  await page.waitForFunction(() => !document.getElementById("lb-boot"), null, { timeout: 60_000 });
  // its first texts are there: a home whose parts have not come in yet has none, and «no texts, nothing moves» would
  // pass for a home that holds still (CI 2026-12-21: the tiles were looked for on the bare background)
  await expect.poll(async () => (await texts(page)).length, { timeout: 60_000, message: "the home's texts are on the stage" }).toBeGreaterThan(0);
  // and so are the others: the counters come first and the wheel, the tiles and the cards after them, and on a slow machine
  // the counters alone held still long enough for `settle` (CI 2026-12-23: «0 ПОПЫТОК» was looked for before the wheel).
  // The light behind the wheel comes last but for the cards, which are on their way by then; another scene has no such hook
  await expect.poll(() => page.evaluate(() => {
    const p = (window as unknown as { __probe: { hook(n: string): { aura: number } | undefined } }).__probe;
    return p.hook("homeEntrance")?.aura ?? 1;
  }), { timeout: 30_000, message: "the home's parts have come in" }).toBe(1);
  await settle(page);
}

/** The home with all it makes by itself while nobody touches it: the night slide, the win's pictures on the graphics card, the
 *  windows made ahead (src/screens/atRest.ts). For a test that counts what is made, asked for or left behind; for a tap `home` is
 *  enough, a player does not wait for all this either. */
export async function homeAtRest(page: Page): Promise<void> {
  await home(page);
  await expect.poll(() => page.evaluate(() => {
    type Probe = { hook(n: string): { keyTag?: unknown; made?: boolean } | undefined; textures(): { label: string }[] };
    const p = (window as unknown as { __probe: Probe }).__probe;
    const made = { night: !!p.hook("homeRects")?.keyTag, windows: !!p.hook("prizes")?.made, win: p.textures().some((t) => t.label.includes("/win-")) };
    return Object.entries(made).filter(([, is]) => !is).map(([what]) => what).join(", ");
  }), { timeout: 60_000, message: "the resting home still makes" }).toBe("");
  await settle(page);
}

/** The game's texts on the canvas (the probe: the bot build has it only with __lbProbe set before the load). */
export const texts = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { texts(): TextReport[] } }).__probe.texts());
/** The browser's frame count now (countFrames). */
export const frame = (page: Page) => page.evaluate(() => (window as unknown as { __frames?: () => number }).__frames?.() ?? 0);
/** `look` is the same as at the last call, and frames were drawn since: the page really holds still. */
export function stillness<T>(page: Page, look: () => Promise<T>, same: (a: T, b: T) => boolean): () => Promise<boolean> {
  let was: { v: T; f: number } | null = null;
  return async () => {
    const f = await frame(page), v = await look();
    const still = !!was && same(was.v, v) && f - was.f >= FRAMES_APART;
    if (!was || !same(was.v, v) || f - was.f >= FRAMES_APART) was = { v, f };
    return still;
  };
}

/** Taps the middle of the container with this label (a button without words) once it is shown and holds still: on a slow machine a button still
 *  sliding in had left the place it was tapped at, and one that waits hidden for its scene stands still at the corner. */
export async function tapLabel(page: Page, label: string, timeout = 20_000): Promise<void> {
  type At = { x: number; y: number } | null;
  interface Node { label?: string; visible: boolean; children?: Node[]; getBounds(): { x: number; y: number; width: number; height: number } }
  let at: At = null;
  const still = stillness(page, async () => (at = await page.evaluate((label): At => {
    const find = (n: Node): Node | null => (!n.visible ? null : n.label === label ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
    const b = find((window as unknown as { __probe: { stage(): Node } }).__probe.stage())?.getBounds(), c = document.querySelector("canvas")!.getBoundingClientRect();
    return b ? { x: c.left + b.x + b.width / 2, y: c.top + b.y + b.height / 2 } : null;
  }, label)), (a, b) => !!a && !!b && Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2);
  // what was seen goes to the log of a failure: CI's own trace cannot be opened everywhere
  const seen: string[] = [], from = Date.now();
  const look = async (): Promise<boolean> => {
    const ok = await still(), p = at as At;
    seen.push(`${Date.now() - from} ms, frame ${await frame(page)}: ${p ? `${p.x.toFixed(1)}, ${p.y.toFixed(1)}` : "none"}`);
    return ok;
  };
  await expect.poll(look, { timeout, intervals: [150], message: `the button «${label}» on the stage, holding still` }).toBe(true).catch((e: unknown) => {
    console.log(`«${label}» was looked for ${seen.length} times, the last of them:\n${seen.slice(-12).join("\n")}`);
    throw e;
  });
  await page.mouse.click(at!.x, at!.y);
}

/** How far a text may move between two looks and still count as standing: some only breathe or bob a little (the home's
 *  «КРУТИТЬ», its tiles, a pulsing button). */
const STILL_PX = 2;
const near = (a: number, b: number) => Math.abs(a - b) <= STILL_PX;

/** Waits until every text of the stage stands, for `max` at the most. Bobbing within STILL_PX is standing: the home never
 *  holds still to the pixel, and each wait there used to last the whole `max` (2026-12-24: 4 of a start's 8.5 seconds). */
export async function settle(page: Page, gap = 300, max = 4000): Promise<void> {
  const still = stillness(page, () => texts(page), (a, b) => a.length === b.length && a.every((t, i) => t.text === b[i].text && near(t.x, b[i].x) && near(t.y, b[i].y)));
  const end = Date.now() + max;
  await still();
  while (Date.now() < end) {
    await page.waitForTimeout(gap);
    if (await still()) return;
  }
}

/** Taps the middle of the first canvas text matching `re` (the canvas has no DOM to click), once it holds still: a text
 *  still sliding in, or pushed down by a row just added, is tapped where it stops, not where it was a moment ago. */
export async function tapText(page: Page, re: RegExp, timeout = 20_000): Promise<void> {
  let hit: TextReport | undefined;
  const still = stillness(page, async () => (hit = (await texts(page)).find((t) => re.test(t.text.replace(/\s+/g, " ")) && !t.off)),
    (a, b) => !!a && !!b && near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h));
  await expect.poll(still, { timeout, intervals: [150], message: `a text ${re} on the stage, holding still` }).toBe(true);
  await page.mouse.click(hit!.x + hit!.w / 2, hit!.y + hit!.h / 2);
}

/** From the home into the wheel game, then taps on the ruby in its hub (the spin button, owner 2026-12-16: no «КРУТИТЬ»
 * over it) until the page asks for a play (`asked`): a tap during the game's entrance waits for it, which takes longer on a
 * software-drawn browser. */
export async function spinOnce(page: Page, asked: () => boolean): Promise<void> {
  // the home has no title ribbon any more: the wheel itself (the middle of a 390 × 844 screen, as tests/e2e/nav.spec.ts) enters the game
  await page.mouse.click(195, 376);
  // wait for the home to go (its «Сапёр» tile is gone)
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "Сапёр"), { timeout: 15_000 }).toBe(false);
  for (let i = 0; i < 8 && !asked(); i++) {
    await settle(page);
    const hub = await page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { wheel: { x: number; y: number } } | undefined } }).__probe.hook("spinShow")?.wheel);
    // the play asked for by the last tap may have come only now: another tap after its answer is a second spin
    if (hub && !asked()) await page.mouse.click(hub.x, hub.y);
    await expect.poll(asked, { timeout: 4_000 }).toBe(true).catch(() => undefined);
  }
  expect(asked(), "the spin button asked the server for a play").toBe(true);
}
