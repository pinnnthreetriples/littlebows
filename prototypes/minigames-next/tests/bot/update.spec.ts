// An open page takes a new build by itself (scenes/homeUpdate.ts): the server names the build it serves in its answers, and
// the page starts over for it once, while its player does nothing on the home. The page's own address always gives this same
// build here, so every page that started over is an old one still: the cache on the way that must not make a loop.
// Time is the browser's fake clock: the home's look at the server (every 45 s) comes in a jump of it.
import { test, expect, type Page } from "@playwright/test";
import { HASH, BILL, INVOICE_URL, QUERY, backHome, entries, go, home, installTelegram, json, mockServer, playBody, settle, spinOnce, stateBody, tapText, texts, tgCalls, toasts, watch, withdrawBody } from "./tg";

const NEXT = "main-NEXT.js";
/** past the page's first minute */
const MINUTE = 61_000;
const LOOK = 46_000;

/** The fake clock with the browser's own frames. The clock's frames are a timer of 16 ms: they do not wait for the drawing, so without a
 *  graphics card what is not drawn yet grew without end (CI 2026-12-23: 39 s behind after two spins), and the page that started over
 *  came up only after it. The browser asks for the next frame when it can draw it, as it does for a player. */
async function clock(page: Page): Promise<void> {
  const ctx = page.context(); // the clock's own script is the context's: the three run in this order
  type Frames = { __frames: [typeof requestAnimationFrame, typeof cancelAnimationFrame] };
  await ctx.addInitScript(() => void ((window as unknown as Frames).__frames = [window.requestAnimationFrame.bind(window), window.cancelAnimationFrame.bind(window)]));
  await page.clock.install();
  await ctx.addInitScript(() => {
    const [ask, cancel] = (window as unknown as Frames).__frames;
    window.requestAnimationFrame = (cb) => ask(() => cb(performance.now()));
    window.cancelAnimationFrame = cancel;
  });
}

async function open(page: Page, state = stateBody(), query = QUERY) {
  let build = "", held: Promise<void> | undefined;
  await clock(page);
  const w = watch(page), opened = entries(page);
  // what the page that is coming up waits for
  let loads = 0;
  const asked = new Set<string>();
  page.on("load", () => void loads++);
  page.on("request", (r) => void asked.add(r.url().split(/[?#]/)[0]));
  for (const end of ["requestfinished", "requestfailed"] as const) page.on(end as "requestfinished", (r) => void asked.delete(r.url().split(/[?#]/)[0]));
  await installTelegram(page);
  await mockServer(page, state);
  await page.route("**/api/state", async (r) => {
    await held;
    await r.fulfill({ status: 200, contentType: "application/json", headers: build ? { "X-Game-Build": build } : {}, body: JSON.stringify(state) });
  });
  return {
    w, opened,
    start: async () => {
      await page.goto(`next/${query}${HASH}`);
      await home(page);
    },
    own: () => page.evaluate(() => document.querySelector<HTMLScriptElement>("script[type=module][src]")!.src.split("/").pop()!),
    deploy: (name = NEXT) => void (build = name),
    /** The server keeps its answers from now on; the returned function lets them go. */
    hold: () => {
      let go!: () => void;
      held = new Promise((done) => (go = done));
      return go;
    },
    /** `ms` go by; measures that the page stays: a fixed wait on purpose */
    stays: async (why: string, ms = LOOK) => {
      const n = opened.length;
      await page.clock.fastForward(ms);
      await page.waitForTimeout(1200);
      expect(opened.length, why).toBe(n);
    },
    /** `ms` go by, and the page starts over and is up again. A look that finds something still moving (a number that came with this very
     *  look jumps in the wallet) leaves it to the next one, 45 s later: on a slow machine the first may be such, the second is not */
    startsOver: async (why: string, ms = LOOK) => {
      const n = opened.length, was = loads;
      if (ms) {
        await page.clock.fastForward(ms);
        const at = Date.now();
        while (opened.length === n && Date.now() - at < 5_000) await page.waitForTimeout(100);
        if (opened.length === n) await page.clock.fastForward(LOOK);
      }
      await expect.poll(() => opened.length, { timeout: 10_000, message: why }).toBe(n + 1);
      await expect.poll(() => (loads > was ? "" : [...asked].join(" ") || "nothing asked"), { timeout: 30_000, message: "the page that started over is up; not answered yet:" }).toBe("");
      await home(page);
    },
  };
}

const probe = (page: Page, fn: "back" | "depth") => page.evaluate((f) => (window as unknown as { __probe: Record<string, () => number> }).__probe[f](), fn);
const shows = async (page: Page, re: RegExp) => (await texts(page)).some((t) => !t.off && re.test(t.text.replace(/\s+/g, " ")));
/** Back to the home, whose own way in is over (a jump of the clock in the middle of it would look at a home still busy). */
const rest = async (page: Page): Promise<void> => {
  await backHome(page);
  await settle(page);
};
/** The page goes to the background or comes back. */
const seen = (page: Page, on: boolean) => page.evaluate((v) => {
  Object.defineProperty(document, "hidden", { value: !v, configurable: true });
  Object.defineProperty(document, "visibilityState", { value: v ? "visible" : "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}, on);

test("a new build on a quiet home: the page starts over once, keeps its address and is no new opening for the statistics", async ({ page }) => {
  const g = await open(page, stateBody({ events: true })), events: { name: string }[] = [];
  await page.route("**/api/events", (r) => (events.push(...(JSON.parse(r.request().postData() ?? "{}") as { events: { name: string }[] }).events), r.fulfill({ status: 204 })));
  await g.start();
  g.deploy();
  await g.startsOver("the new build is taken", MINUTE);
  expect(new URL(g.opened[1]).search).toBe(QUERY);
  expect(new URL(page.url()).hash, "Telegram's data").toBe(HASH);
  expect(await page.evaluate(() => sessionStorage.getItem("lbReloadAt")), "a lost piece still has its own reload").toBeNull();
  await g.stays("the page came up old: no second time", MINUTE);
  await g.stays("nor later");
  const count = (name: string) => events.filter((e) => e.name === name).length;
  expect([count("page_open"), count("assets_ready"), count("game_ready"), count("scene_view")]).toEqual([1, 1, 1, 1]);
  // another build after it is taken again
  g.deploy("main-LATER.js");
  await g.startsOver("the build after it");
});

test("the same build, or a server that names none: the page stays", async ({ page }) => {
  const g = await open(page);
  await g.start();
  const asked = g.w.count("/api/state");
  await g.stays("no build is named", MINUTE);
  g.deploy(await g.own());
  await g.stays("the same build");
  await g.stays("the same build, later");
  expect(g.w.count("/api/state") - asked, "the home looked each time").toBe(3);
});

test("a finger that lies still, an open sheet, the room: the page waits for the quiet home", async ({ page }) => {
  const g = await open(page);
  await g.start();
  g.deploy();
  await page.mouse.move(195, 780);
  await page.mouse.down();
  await g.stays("a finger on the screen", MINUTE);
  await page.mouse.up();
  await page.mouse.click(367, 37); // the tries chip: «ПОПЫТКИ»
  await expect.poll(() => probe(page, "depth"), { timeout: 10_000 }).toBe(2);
  await g.stays("an open sheet");
  await g.stays("an open sheet, later");
  await rest(page);
  await go(page, "room");
  await g.stays("the room");
  await rest(page);
  await g.startsOver("the home is quiet");
});

test("a play the server has not answered: the page waits until the player has it, for a new page would pay again", async ({ page }) => {
  test.slow(); // two spins, the second one whole
  const state = stateBody(), tier = state.games[0].tiers[0];
  // the play's sector (playBody's) is empty: nothing opens after its window
  state.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x) => (x.index === 2 ? { ...x, videos: 0 } : x)) }];
  const g = await open(page, state);
  let answers = false;
  await page.route("**/api/play", (r) => (answers ? json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], product_name: "Пусто", price_cents: 0 })) : undefined));
  await g.start();
  g.deploy();
  await spinOnce(page, () => g.w.count("/api/play") > 0);
  // every jump is past the request's own 10 s and the pause before its repeat: after three of them the page gives up
  await expect.poll(async () => {
    await g.stays("a spin");
    return (await toasts(page)).join();
  }, { timeout: 60_000 }).toMatch(/Нет связи/);
  await rest(page);
  await g.stays("the unanswered play");
  await g.stays("the unanswered play, later");
  answers = true;
  const before = g.w.count("/api/play");
  await spinOnce(page, () => g.w.count("/api/play") > before);
  expect(new Set(g.w.of("/api/play").map((h) => h.body!.request_id)).size, "one play however often it was sent").toBe(1);
  await expect.poll(() => shows(page, /^НЕ ПОВЕЗЛО$/), { timeout: 60_000 }).toBe(true);
  await g.stays("the win window");
  await rest(page);
  await g.startsOver("the play is over");
});

test("a payment made in the chat: the page waits until its tries have come", async ({ page }) => {
  const state = stateBody(), g = await open(page, state);
  await installTelegram(page, { invoice: "failed" }); // the client would not open the invoice here: its link opens in the chat
  await page.route("**/api/tries/buy", (r) => json(r, { url: INVOICE_URL, id: BILL, method: "stars" }));
  await g.start();
  g.deploy();
  await page.mouse.click(367, 37);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(async () => (await tgCalls(page)).some((c) => c[0] === "openTelegramLink"), { timeout: 10_000 }).toBe(true);
  await rest(page);
  // the wallet is watched for a while first (8 reads, 2 s apart): the wait for the payment outlasts it
  for (let i = 0; i < 9; i++) {
    await page.clock.fastForward(2100);
    await page.waitForTimeout(300);
  }
  await g.stays("the player pays", MINUTE);
  await g.stays("the player still pays");
  state.tries.balance += 5;
  state.settled = [BILL];
  await seen(page, true); // back in the game: the wallet is read again
  await expect.poll(async () => (await toasts(page)).join(), { timeout: 20_000 }).toMatch(/Попытки/i);
  await g.startsOver("the payment has come");
});

test("an open deck: the page waits until it is closed", async ({ page }) => {
  const g = await open(page);
  let held = true;
  await page.route("**/api/plays/last", (r) => json(r, held ? playBody() : null));
  g.deploy(); // known from the start: the home asks nothing while a deck is open
  await g.start();
  await expect.poll(() => shows(page, /^ПРОДАТЬ$/), { timeout: 40_000 }).toBe(true);
  await g.stays("the deck", MINUTE);
  await g.stays("the deck, later");
  held = false;
  await rest(page);
  await g.startsOver("the deck is closed");
});

test("in the background nothing happens; back from it the page starts over at once", async ({ page }) => {
  const g = await open(page);
  await g.start();
  await seen(page, false);
  g.deploy();
  await g.stays("hidden", MINUTE);
  await g.stays("hidden, later");
  const back = g.startsOver("back from the background", 0);
  await seen(page, true);
  await back;
});

test("back from the background and touched: the page waits until the player is still", async ({ page }) => {
  const g = await open(page);
  await g.start();
  await seen(page, false);
  g.deploy();
  await g.stays("hidden", MINUTE);
  // the touch comes while the answer that names the new build is still on its way: answered at once, a slow machine started the page
  // over before the click got there (CI 2026-12-24)
  const answer = g.hold(), asked = g.w.count("/api/state");
  await seen(page, true);
  await expect.poll(() => g.w.count("/api/state"), { timeout: 10_000, message: "the page that is back asks the server" }).toBeGreaterThan(asked);
  await page.mouse.click(195, 780);
  answer();
  await g.stays("the player is here", 1000);
  expect(g.opened.length, "the touched page is the one that was opened").toBe(1);
  await g.startsOver("half a minute without a touch");
});

test("opened by the bot's «Вывести»: the sheet it asked for does not open again after a new build", async ({ page }) => {
  const g = await open(page, stateBody({ stars: 600, withdraw: withdrawBody({ state: "run", left: 14 * 86400 }) }), `${QUERY}&open=withdraw`);
  await g.start();
  await expect.poll(() => shows(page, /^ВЫВОД ЗВЁЗД$/), { timeout: 20_000 }).toBe(true);
  await rest(page);
  g.deploy();
  await g.startsOver("the new build", MINUTE);
  expect(new URL(page.url()).search).toBe(QUERY);
  await page.waitForTimeout(3000); // measures that nothing opens: a fixed wait on purpose
  expect(await probe(page, "depth")).toBe(1);
});

// ---- the wheel the owner edited meanwhile: the same quiet home, but no half minute of rest ----
type State = ReturnType<typeof stateBody>;
/** The owner's edit: the wheel's first sector gives one more try. */
function editWheel(state: State): void {
  const [tier] = state.games[0].tiers;
  state.games[0].tiers = [{ ...tier, sectors: tier.sectors.map((x, i) => (i ? x : { ...x, videos: 0, tries: x.tries + 1 })) }];
}

test("the owner edited the wheel: the home starts over with it at its next look, never under an open sheet", async ({ page }) => {
  const state = stateBody(), g = await open(page, state);
  await g.start();
  await page.mouse.click(367, 37); // the tries chip: «ПОПЫТКИ»
  await expect.poll(() => probe(page, "depth"), { timeout: 10_000 }).toBe(2);
  editWheel(state);
  await g.stays("an open sheet");
  await rest(page);
  await page.mouse.click(195, 780); // a touch a moment before the look
  await g.startsOver("the edited wheel");
  await g.stays("the page has the new wheel");
});

test("the owner edited the wheel under a play the server has not answered: a new page would pay for it again", async ({ page }) => {
  test.slow();
  const state = stateBody(), g = await open(page, state);
  let answers = false;
  await page.route("**/api/play", (r) => (answers ? json(r, playBody({ videos: 0, order_id: null, held: false, cards: [], product_name: "Пусто", price_cents: 0 })) : undefined));
  await g.start();
  await spinOnce(page, () => g.w.count("/api/play") > 0);
  await expect.poll(async () => {
    await g.stays("a spin");
    return (await toasts(page)).join();
  }, { timeout: 60_000 }).toMatch(/Нет связи/);
  await rest(page);
  editWheel(state);
  await g.stays("the unanswered play");
  answers = true;
  const before = g.w.count("/api/play");
  await spinOnce(page, () => g.w.count("/api/play") > before);
  expect(new Set(g.w.of("/api/play").map((h) => h.body!.request_id)).size, "one play however often it was sent").toBe(1);
});
