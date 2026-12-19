// The swipe deck: one card at a time, left = sell, right = keep. Drags with the mouse (pointer events) and one with a
// real touch (CDP touch events), a spring-back, a fast flick, a tap on a side label, and the frame budget during a drag.
import { test, expect, K, type Page } from "./fast";
import { open, SIZES, texts, throughChest, type TextReport } from "./helpers";
import { MESSAGES, type Lang } from "./langs";

const CARD = { x: 195, y: 425 };
/** opens the 5-video win window, the chest, and waits for the deck */
async function toDeck(page: Page, q = "high"): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `q=${q}&keys=0&show=4&tele=1&disc=50`);
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "ОТКРЫТЬ СУНДУК"), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const b = (await texts(page)).find((t) => t.text === "ОТКРЫТЬ СУНДУК")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  // the chest falls and waits for a tap, opens and deals; the deck takes the finger once the buttons are up
  await throughChest(page);
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)), null, { timeout: 30_000 });
  await buttonsUp(page);
  await cardUp(page);
  await page.waitForTimeout(1500);
}
/** the deck takes the finger once its buttons are in (on a busy machine later than a fixed wait) */
const buttonsUp = (page: Page) =>
  expect.poll(() => page.evaluate(() => !!(window as unknown as { __probe: { hook(n: string): { buttons: unknown } | undefined } }).__probe.hook("deck")?.buttons), { timeout: 30_000 }).toBe(true);
const counter = async (page: Page) => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).find((t) => /^\d+ \/ \d+$/.test(t)) ?? "";
/** how many cards were sold ("s") or kept ("g") — the deck reports it to the checks */
const pile = (page: Page, side: "s" | "g") =>
  page.evaluate((side) => {
    const d = (window as unknown as { __probe: { hook(n: string): { sold: number; kept: number } | undefined } }).__probe.hook("deck");
    return d ? (side === "s" ? d.sold : d.kept) : -1;
  }, side);
/** the next card has come up and can be taken (on a busy machine later than a fixed wait) */
const cardUp = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): { busy: boolean } | undefined } }).__probe.hook("deck")?.busy), { timeout: 10_000 }).toBe(false);
async function drag(page: Page, dx: number, ms: number, steps = 12): Promise<void> {
  await page.mouse.move(CARD.x, CARD.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(CARD.x + (dx * i) / steps, CARD.y + i);
    await page.waitForTimeout(ms / steps);
  }
  await page.mouse.up();
}

test("swipe left sells, swipe right keeps, a short drag springs back", async ({ page }) => {
  await toDeck(page);
  expect(await counter(page)).toBe("1 / 5");
  await drag(page, -40, 600);
  await page.waitForTimeout(900);
  expect(await counter(page)).toBe("1 / 5");
  expect([await pile(page, "s"), await pile(page, "g")]).toEqual([0, 0]);
  await drag(page, -150, 500);
  await page.waitForTimeout(1600);
  expect(await counter(page)).toBe("2 / 5");
  expect(await pile(page, "s")).toBe(1);
  await cardUp(page);
  await drag(page, 150, 500);
  await page.waitForTimeout(1800);
  expect(await counter(page)).toBe("3 / 5");
  expect(await pile(page, "g")).toBe(1);
});

// (the rule itself, apart from the screen: tests/unit/swipe.test.ts)
test("a fast flick decides, a tap on a side button decides, the next card can be dragged at once", async ({ page }) => {
  await toDeck(page);
  // a short fast flick (shorter than the threshold): 60 px in 60 ms, the events carrying their own times (the
  // software-drawn test browser would otherwise stamp them a heavy frame apart; real seconds are game seconds / K)
  const cdp = await page.context().newCDPSession(page);
  const T = Date.now() / 1000;
  const ev = (type: string, dx: number, dt: number) =>
    cdp.send("Input.dispatchMouseEvent", { type, x: CARD.x + dx, y: CARD.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, timestamp: T + dt / K });
  await ev("mousePressed", 0, 0);
  for (const [dx, dt] of [[20, 0.02], [40, 0.04], [60, 0.06]]) await ev("mouseMoved", dx, dt);
  await ev("mouseReleased", 60, 0.065);
  await page.waitForTimeout(1800);
  expect(await counter(page)).toBe("2 / 5");
  expect(await pile(page, "g")).toBe(1);
  // the next card right away (before the kept one has landed)
  await cardUp(page);
  await drag(page, -150, 300);
  await page.waitForTimeout(400);
  expect(await counter(page)).toBe("3 / 5");
  await page.waitForTimeout(1500);
  await cardUp(page); // a tap while the last card still flies is not taken (deck.ts tapSide)
  await page.mouse.click(99, 771);
  await page.waitForTimeout(1800);
  expect(await counter(page)).toBe("4 / 5");
  expect(await pile(page, "s")).toBe(2);
});

test("a real touch drag sells; frames stay smooth while dragging", async ({ page }) => {
  await toDeck(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
  // the numbers of the drag alone (not the chest's opening before it)
  await page.evaluate(() => (window as unknown as { __tele: { reset(): void } }).__tele.reset());
  await touch("touchStart", CARD.x, CARD.y);
  for (let i = 1; i <= 20; i++) {
    await touch("touchMove", CARD.x - i * 8, CARD.y + i);
    await page.waitForTimeout(25);
  }
  await touch("touchEnd", 0, 0);
  await page.waitForTimeout(1600);
  expect(await counter(page)).toBe("2 / 5");
  expect(await pile(page, "s")).toBe(1);
  const tele = await page.evaluate(() => (window as unknown as { __tele?: { snapshot(): { p95: number; drawCallsMax: number; scene: string } } }).__tele?.snapshot());
  console.log("drag telemetry", JSON.stringify(tele));
  // the deck while dragging (the stage, the stack, the tags, the buttons, the light behind) within the big-win budget of docs/SPEC.md §4
  expect(tele?.drawCallsMax ?? 99).toBeLessThanOrEqual(70);
});

test("deciding every card ends in the summary", async ({ page }) => {
  await toDeck(page);
  for (let i = 0; i < 5; i++) {
    await cardUp(page);
    await drag(page, i % 2 ? 150 : -150, 300);
    await page.waitForTimeout(500);
  }
  await expect.poll(async () => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).join(" | "), { timeout: 60_000 }).toMatch(/ГОТОВО/);
});

test("a reload in the middle of the deck keeps the decided cards counted", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("index.html?demo");
  await page.evaluate(() => localStorage.clear());
  await open(page, "q=high&keys=0&held=5");
  // the undecided deck comes back in its chest, which waits for a tap
  await throughChest(page);
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /^1\s*\/\s*5$/.test(t.text)), null, { timeout: 40_000 });
  await buttonsUp(page);
  await page.waitForTimeout(1500);
  await drag(page, -150, 300);
  await page.waitForTimeout(1600);
  await cardUp(page);
  await drag(page, 150, 300);
  await page.waitForTimeout(400);
  expect(await counter(page)).toBe("3 / 5");
  // the choices are on the device before the cards have even landed
  const saved = await page.evaluate(() => localStorage.getItem("lbDeck:1"));
  expect(JSON.parse(saved ?? "{}")).toEqual({ "1": "s", "2": "g" });
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __probe?: unknown }).__probe, null, { timeout: 40_000 });
  await throughChest(page);
  await page.waitForFunction(() => (window as unknown as { __probe?: { texts(): { text: string }[] } }).__probe?.texts().some((t) => /^3\s*\/\s*5$/.test(t.text)), null, { timeout: 40_000 });
  await buttonsUp(page);
  expect([await pile(page, "s"), await pile(page, "g")]).toEqual([1, 1]);
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(900);
    await cardUp(page);
    await drag(page, -150, 300);
  }
  // the summary sends the whole deck to the server; then the stored choices go
  await page.waitForFunction(() => localStorage.getItem("lbDeck:1") === null, null, { timeout: 60_000 });
});

test("after a sale the summary leads to the room (old deck-end.js), and Back comes home", async ({ page }) => {
  await toDeck(page);
  for (let i = 0; i < 5; i++) {
    await cardUp(page);
    await drag(page, -150, 300);
    await page.waitForTimeout(500);
  }
  const has = (re: string) => page.evaluate((re) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => new RegExp(re).test(t.text.replace(/\s+/g, " "))), re);
  await expect.poll(() => has("^В КОМНАТУ$"), { timeout: 60_000 }).toBe(true);
  expect(await has("^ГОТОВО$")).toBe(true);
  expect(await has("^К КОЛЕСУ$")).toBe(true);
  await page.waitForTimeout(1200);
  const b = (await texts(page)).find((t) => t.text.replace(/\s+/g, " ") === "В КОМНАТУ")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  // the first time the first-key scene plays (old room/reveal.js), then the room: its scene is up with its title (the
  // room has no spin button: its wheel is thrown by the finger)
  const inRoom = () => page.evaluate(() => {
    type N = { label?: string; visible: boolean; children?: N[] };
    const find = (c: N): boolean => (c.label === "room" && c.visible) || (c.children ?? []).some(find);
    return find((window as unknown as { __probe: { stage(): N } }).__probe.stage());
  });
  await expect.poll(async () => inRoom(), { timeout: 60_000 }).toBe(true);
  // the room, then the game mode it was opened from: two steps back to the home
  const depth = () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
  // each step once the change of scenes before it is over (a Back asked for during one is only taken after it)
  const still = () => expect.poll(() => page.evaluate(() => (window as unknown as { __probe: { busy(): boolean } }).__probe.busy()), { timeout: 30_000 }).toBe(false);
  await still();
  for (let i = 0; i < 4 && (await depth()) > 1; i++) {
    await page.goBack();
    await page.waitForTimeout(3000);
    await still();
  }
  expect(await depth()).toBe(1);
  await expect.poll(() => has("СКИДКА"), { timeout: 30_000 }).toBe(true);
});

// ---- the key nest (src/games/chest/nest.ts): the one place for the keys, at every window size ----
interface Rect { x: number; y: number; w: number; h: number }
interface DeckHook { left: number; busy: boolean; sold: number; kept: number; keys: number; flying: number; nest: Rect; buttons: { s: Rect; g: Rect } | null }
interface SummaryHook { ribbon: Rect; note: Rect; medals: { name: string; ring: Rect; icon: Rect }[]; flying: number }
const hook = <T,>(page: Page, name: string) => page.evaluate((n) => (window as unknown as { __probe: { hook(n: string): unknown } }).__probe.hook(n), name) as Promise<T | undefined>;
/** boxes that overlap by more than a hair (a gold rim's soft edge) */
const meet = (a: Rect, b: Rect, gap = 1) => a.x < b.x + b.w - gap && b.x < a.x + a.w - gap && a.y < b.y + b.h - gap && b.y < a.y + a.h - gap;
const box = (t: TextReport): Rect => ({ x: t.x, y: t.y, w: t.w, h: t.h });
/** the sprites of a flying key still in the scene (a key that did not land stays hanging, owner 2026-12-15) */
const strays = (page: Page) =>
  page.evaluate(() => {
    type N = { label?: string; visible: boolean; children?: N[] };
    const walk = (c: N): number => (c.label === "flyKey" ? 1 : 0) + (c.children ?? []).reduce((n, k) => n + walk(k), 0);
    return walk((window as unknown as { __probe: { stage(): N } }).__probe.stage());
  });
const tap = async (page: Page, re: RegExp) => {
  const t = (await texts(page)).find((x) => re.test(x.text.replace(/\s+/g, " ")));
  expect(t, `a button ${re}`).toBeTruthy();
  await page.mouse.click(t!.x + t!.w / 2, t!.y + t!.h / 2);
};
const has = (page: Page, re: RegExp) => texts(page).then((all) => all.some((x) => re.test(x.text.replace(/\s+/g, " "))));
/** `left` cards are left and the top one takes a tap (the sold one has flown off, the next has come forward) */
const nextCard = (page: Page, left: number) =>
  expect.poll(async () => { const d = await hook<DeckHook>(page, "deck"); return d && [d.left, d.busy]; }, { timeout: 15_000 }).toEqual([left, false]);
/** the deck of `n` cards (room found; three or four come as a fan, five and more in the chest, which is tapped) at a window size */
async function deckAt(page: Page, w: number, h: number, n: number, extra = "secret", lang: Lang = "ru"): Promise<void> {
  // the win window's button says the short word where the full one does not fit (320 × 480)
  const openWords = [MESSAGES[lang]["win.open"], MESSAGES[lang]["win.open.short"]];
  await page.setViewportSize({ width: w, height: h });
  await open(page, `q=high&keys=0&show=4&cards=${n}&${extra}`);
  await page.waitForFunction((o) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => o.includes(t.text)), openWords, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await tap(page, new RegExp(`^(${openWords.join("|")})$`));
  // five and more come in the chest, which waits for a tap
  if (n >= 5) await throughChest(page);
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /^\p{Nd}+\s*\/\s*\p{Nd}+$/u.test(t.text)), null, { timeout: 30_000 });
  // the buttons and the nest come in after the last card has landed (on a slow machine later than a fixed wait)
  await buttonsUp(page);
  await page.waitForTimeout(2500);
}

test("the nest counts every sale, quick ones too, and none is lost in the air", async ({ page }) => {
  await deckAt(page, 390, 844, 5);
  expect((await hook<DeckHook>(page, "deck"))?.keys).toBe(0);
  // three sales one after another, each as soon as the next card takes the finger; one keep between
  for (const [i, dx] of [-150, -150, 150, -150].entries()) {
    await nextCard(page, 5 - i);
    await drag(page, dx, 200);
    await page.waitForTimeout(450);
  }
  await expect.poll(async () => (await hook<DeckHook>(page, "deck"))?.flying, { timeout: 15_000 }).toBe(0);
  const d = (await hook<DeckHook>(page, "deck"))!;
  expect([d.sold, d.kept, d.keys]).toEqual([3, 1, 3]);
  // the nest shows the number it holds, away from the buttons and the card counter
  await page.waitForTimeout(4000);
  const all = await texts(page);
  expect(all.some((t) => t.text === "3")).toBe(true);
  const nest = (await hook<DeckHook>(page, "deck"))!.nest;
  for (const t of all.filter((x) => /^(ПРОДАТЬ|ОСТАВИТЬ|\d+ \/ \d+)$/.test(x.text.replace(/\s+/g, " ")))) expect(meet(nest, box(t)), `the nest and ${t.text}`).toBe(false);
  expect(await strays(page)).toBe(0);
});

for (const [w, h] of SIZES)
  test(`${w}×${h}: the nest keeps clear of the deck's parts and, on the summary, the key's medal of the ribbon, medals, lines and buttons`, async ({ page }) => {
    await deckAt(page, w, h, 3);
    const quiet = async () => {
      const d = (await hook<DeckHook>(page, "deck"))!;
      const all = await texts(page);
      for (const t of all.filter((x) => /^(ПРОДАТЬ|ОСТАВИТЬ|\d+ \/ \d+)$/.test(x.text.replace(/\s+/g, " ")))) expect(meet(d.nest, box(t)), `the nest and ${t.text}`).toBe(false);
      expect(d.nest.x).toBeGreaterThanOrEqual(0);
      expect(d.nest.x + d.nest.w).toBeLessThanOrEqual(w);
    };
    await quiet();
    for (let i = 0; i < 3; i++) {
      await nextCard(page, 3 - i);
      await page.waitForTimeout(600);
      await tap(page, /^ПРОДАТЬ$/);
      await page.waitForTimeout(700);
      if (i === 0) {
        await page.waitForTimeout(3500);
        await quiet();
      }
    }
    await expect.poll(() => has(page, /^В КОМНАТУ$/), { timeout: 60_000 }).toBe(true);
    await page.waitForTimeout(1500);
    const s = (await hook<SummaryHook>(page, "summary"))!;
    const all = await texts(page);
    const buttons = all.filter((x) => /^(К КОЛЕСУ|В КОМНАТУ)$/.test(x.text)).map((x): [string, Rect] => [x.text, box(x)]);
    const key = s.medals.find((m) => m.name === "nt_key")!;
    expect(key, "the key's medal").toBeTruthy();
    // everything sold, nothing kept: no «0 videos» medal, the key's medal stands alone
    expect(s.medals.map((m) => m.name)).toEqual(["nt_key"]);
    // the key itself (the nest's key, risen into its medal) stands clear of the ribbon, the other medal, the line and the buttons
    for (const [name, r] of [["ribbon", s.ribbon], ["line", s.note], ...buttons] as [string, Rect][]) expect(meet(key.icon, r, 2), `the key and the ${name}`).toBe(false);
    // the medals stand clear of each other, the line and the buttons
    for (const [name, r] of [["line", s.note], ...buttons] as [string, Rect][]) expect(meet(key.ring, r, 2), `the key medal and the ${name}`).toBe(false);
    expect(s.flying).toBe(0);
    expect(await strays(page)).toBe(0);
    // the number of keys is told once, by the medal (+3), not again by a counter left on the stage
    expect(all.filter((x) => x.text === "+3")).toHaveLength(1);
  });

test("no sale: the summary has no key medal, the line says the videos come to the chat, the way on is the wheel", async ({ page }) => {
  await deckAt(page, 390, 844, 3);
  for (let i = 0; i < 3; i++) {
    await nextCard(page, 3 - i);
    await page.waitForTimeout(600);
    await tap(page, /^ОСТАВИТЬ$/);
    await page.waitForTimeout(700);
  }
  await expect.poll(() => has(page, /^К КОЛЕСУ$/), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1200);
  const s = (await hook<SummaryHook>(page, "summary"))!;
  expect(s.medals.map((m) => m.name)).toEqual(["ic_video"]);
  expect(await has(page, /^В КОМНАТУ$/)).toBe(false);
  expect(await has(page, /Видео придут в чат/)).toBe(true);
  expect(await strays(page)).toBe(0);
});

// before the room is found a sale gives a key too, and the screen says and shows the same (owner 2026-12-18: the summary
// said «5 КЛЮЧЕЙ ТВОИ» under a star, the nest counted «?», the line spoke of a surprise)
test("before the room is found a sale shows a key: the nest counts, the summary's medal is a key, no surprise", async ({ page }) => {
  await deckAt(page, 390, 844, 3, "keys=0");
  for (let i = 0; i < 3; i++) {
    await nextCard(page, 3 - i);
    await page.waitForTimeout(600);
    await tap(page, /^ПРОДАТЬ$/);
    await page.waitForTimeout(700);
  }
  await expect.poll(() => has(page, /^В КОМНАТУ$/), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1200);
  const s = (await hook<SummaryHook>(page, "summary"))!;
  expect(s.medals.map((m) => m.name)).toEqual(["nt_key"]);
  // the number stands on the ring; no «+3 ключа» line under it (owner 2026-12-18)
  expect(await has(page, /^КЛЮЧ/)).toBe(false);
  expect(await has(page, /^\+3$/)).toBe(true);
  expect(await has(page, /Ключи откроют секретную комнату/)).toBe(true);
  expect(await has(page, /сюрприз|^\?$/i)).toBe(false);
});

// sold and kept: each medal's number on its ring and ONE line under the podium for both (owner 2026-12-18: «ВИДЕО В ЧАТ»
// of its own beside «Ключи откроют…» was one line too many)
test("sold and kept: one line under the podium tells of both, no line of each medal's own", async ({ page }) => {
  await deckAt(page, 390, 844, 3);
  for (const [i, side] of [/^ПРОДАТЬ$/, /^ОСТАВИТЬ$/, /^ПРОДАТЬ$/].entries()) {
    await nextCard(page, 3 - i);
    await page.waitForTimeout(600);
    await tap(page, side);
    await page.waitForTimeout(700);
  }
  await expect.poll(() => has(page, /^В КОМНАТУ$/), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(1200);
  const s = (await hook<SummaryHook>(page, "summary"))!;
  expect(s.medals.map((m) => m.name)).toEqual(["nt_key", "ic_video"]);
  expect(await has(page, /^\+2$/)).toBe(true);
  expect(await has(page, /^1$/)).toBe(true);
  expect(await has(page, /^ВИДЕО В ЧАТ$/)).toBe(false);
  expect(await has(page, /Видео придут в\s?чат, ключи\s?откроют секретную комнату/)).toBe(true);
});

// the two buttons (ПРОДАТЬ, ОСТАВИТЬ) stand whole inside the screen, apart from each other, on every window size
// (on 320 × 480 their frames went over the edges)
for (const [w, h] of SIZES)
  test(`${w}×${h}: the deck's two buttons are wholly on the screen, one beside the other`, async ({ page }) => {
    await deckAt(page, w, h, 3);
    const b = (await hook<DeckHook>(page, "deck"))!.buttons!;
    expect(b, "the buttons").toBeTruthy();
    for (const k of ["s", "g"] as const) {
      expect(b[k].x, `${k}: left edge`).toBeGreaterThanOrEqual(0);
      expect(b[k].x + b[k].w, `${k}: right edge`).toBeLessThanOrEqual(w);
      expect(b[k].y + b[k].h, `${k}: bottom edge`).toBeLessThanOrEqual(h);
    }
    expect(b.s.x + b.s.w, "the buttons do not overlap").toBeLessThanOrEqual(b.g.x + 1);
  });

// the nest's hint: plain words, at least 12 px at every window size, never squeezed, wholly inside the capsule (ru, de, ar)
for (const lang of (process.env.PW_LANGS ?? "ru,de,ar").split(",") as Lang[])
  for (const [w, h] of SIZES)
    test(`${lang} ${w}×${h}: the nest's hint reads (12 px and up, not squeezed, inside its capsule)`, async ({ page }) => {
      await deckAt(page, w, h, 3, `secret&lang=${lang}`, lang);
      const nest = (await hook<DeckHook>(page, "deck"))!.nest;
      const lines = (await texts(page)).filter((t) => t.y >= nest.y - 1 && t.y + t.h <= nest.y + nest.h + 1 && t.x >= nest.x - 1 && t.x < nest.x + nest.w);
      expect(lines.length, "the hint's two lines").toBe(2);
      for (const t of lines) {
        expect(t.px, t.text).toBeGreaterThanOrEqual(12);
        expect(t.squeeze, t.text).toBe(1);
        expect(t.x, t.text).toBeGreaterThanOrEqual(nest.x);
        expect(t.x + t.w, t.text).toBeLessThanOrEqual(nest.x + nest.w);
      }
    });
