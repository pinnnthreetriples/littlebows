// The swipe deck: one card at a time, left = sell, right = keep. Drags with the mouse (pointer events) and one with a
// real touch (CDP touch events), a spring-back, a fast flick, a tap on a side label, and the frame budget during a drag.
import { test, expect, K, type Page } from "./fast";
import { open, texts } from "./helpers";

const CARD = { x: 195, y: 425 };
/** opens the 5-video win window, the chest, and waits for the deck */
async function toDeck(page: Page, q = "high"): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `q=${q}&keys=0&show=4&tele=1`);
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => t.text === "ОТКРЫТЬ"), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  const b = (await texts(page)).find((t) => t.text === "ОТКРЫТЬ")!;
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
  // the chest falls, opens by itself when nobody taps, and deals; the deck takes the finger once the buttons are up
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /^1\s*\/\s*\d+$/.test(t.text)), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
}
const counter = async (page: Page) => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).find((t) => /^\d+ \/ \d+$/.test(t)) ?? "";
/** how many cards were sold ("s") or kept ("g") — the deck reports it to the checks */
const pile = (page: Page, side: "s" | "g") =>
  page.evaluate((side) => {
    const d = (window as unknown as { __probe: { hook(n: string): { sold: number; kept: number } | undefined } }).__probe.hook("deck");
    return d ? (side === "s" ? d.sold : d.kept) : -1;
  }, side);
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
  await drag(page, -150, 300);
  await page.waitForTimeout(400);
  expect(await counter(page)).toBe("3 / 5");
  await page.waitForTimeout(1500);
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
    await drag(page, i % 2 ? 150 : -150, 300);
    await page.waitForTimeout(500);
  }
  await expect.poll(async () => (await texts(page)).map((t) => t.text.replace(/\s+/g, " ")).join(" | "), { timeout: 60_000 }).toMatch(/ГОТОВО!/);
});

test("a reload in the middle of the deck keeps the decided cards counted", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("index.html?demo");
  await page.evaluate(() => localStorage.clear());
  await open(page, "q=high&keys=0&held=5");
  await page.waitForFunction(() => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => /^1\s*\/\s*5$/.test(t.text)), null, { timeout: 40_000 });
  await page.waitForTimeout(1500);
  await drag(page, -150, 300);
  await page.waitForTimeout(1600);
  await drag(page, 150, 300);
  await page.waitForTimeout(400);
  expect(await counter(page)).toBe("3 / 5");
  // the choices are on the device before the cards have even landed
  const saved = await page.evaluate(() => localStorage.getItem("lbDeck:1"));
  expect(JSON.parse(saved ?? "{}")).toEqual({ "1": "s", "2": "g" });
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __probe?: { texts(): { text: string }[] } }).__probe?.texts().some((t) => /^3\s*\/\s*5$/.test(t.text)), null, { timeout: 40_000 });
  expect([await pile(page, "s"), await pile(page, "g")]).toEqual([1, 1]);
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(900);
    await drag(page, -150, 300);
  }
  // the summary sends the whole deck to the server; then the stored choices go
  await page.waitForFunction(() => localStorage.getItem("lbDeck:1") === null, null, { timeout: 60_000 });
});

test("after a sale the summary leads to the room (old deck-end.js), and Back comes home", async ({ page }) => {
  await toDeck(page);
  for (let i = 0; i < 5; i++) {
    await drag(page, -150, 300);
    await page.waitForTimeout(500);
  }
  const has = (re: string) => page.evaluate((re) => (window as unknown as { __probe: { texts(): { text: string }[] } }).__probe.texts().some((t) => new RegExp(re).test(t.text.replace(/\s+/g, " "))), re);
  await expect.poll(() => has("^В КОМНАТУ$"), { timeout: 60_000 }).toBe(true);
  expect(await has("^ГОТОВО!$")).toBe(true);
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
  await expect.poll(async () => (await inRoom()) && (await has("^СЕКРЕТНАЯ КОМНАТА$")), { timeout: 60_000 }).toBe(true);
  // the room, then the game mode it was opened from: two steps back to the home
  const depth = () => page.evaluate(() => (window as unknown as { __probe: { depth(): number } }).__probe.depth());
  for (let i = 0; i < 4 && (await depth()) > 1; i++) {
    await page.goBack();
    await page.waitForTimeout(3000);
  }
  expect(await depth()).toBe(1);
  await expect.poll(() => has("СКИДКА"), { timeout: 30_000 }).toBe(true);
});
