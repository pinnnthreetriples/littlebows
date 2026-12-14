// The way into the secret room and back (fx/portal.ts), as the player takes it: tap the home's door, the key opens it,
// the tunnel carries the player to the room; back, the tunnel carries them home. Five round trips: no errors, each
// scene arrives, and the memory comes back to where it was (the portal's pictures leave the GPU after every trip).
import { test, expect, type Page } from "@playwright/test";
import { open, probe } from "./helpers";

interface Mem { heapMiB: number; atlas: { pages: number; mib: number }; sprites: number }
type Win = { __tele: { snapshot(): { scene: string; textureMiB: number } }; __probe: { stage(): unknown; busy(): boolean }; __gaps: number[] };

const scene = (page: Page) => page.evaluate(() => (window as unknown as Win).__tele.snapshot().scene);
const busy = (page: Page) => page.evaluate(() => (window as unknown as Win).__probe.busy());
const textureMiB = (page: Page) => page.evaluate(() => (window as unknown as Win).__tele.snapshot().textureMiB);
/** a container of the stage by its label, if it is there and shown: its middle on the screen */
const find = (page: Page, label: string) =>
  page.evaluate((l) => {
    type C = { label?: string; visible: boolean; children?: C[]; getBounds(): { x: number; y: number; width: number; height: number } };
    const f = (c: C): C | undefined => (c.label === l && c.visible ? c : (c.children ?? []).map(f).find(Boolean));
    const d = f((window as unknown as Win).__probe.stage() as C);
    if (!d) return null;
    const r = d.getBounds();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, label);
/** waits until the trip is over: the navigation is done (the scene is named as the trip starts), the scene is `id`
 * and the portal's layer is gone */
async function arrived(page: Page, id: string): Promise<void> {
  await expect.poll(() => scene(page), { timeout: 20_000 }).toBe(id);
  await expect.poll(() => busy(page), { timeout: 20_000 }).toBe(false);
  await expect.poll(() => find(page, "portal"), { timeout: 20_000 }).toBeNull();
}

test("door → room → back, five times", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // every frame's length, to report the longest ones of the trips
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    w.__gaps = [];
    let last = 0;
    const tick = (t: number) => {
      if (last) w.__gaps.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const errors = await open(page, "q=low&keys=99");
  // the portal's pictures are fetched a moment after the door shows
  await page.waitForTimeout(3000);
  const gc = async () => {
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => (globalThis as unknown as { gc?: () => void }).gc?.());
      await page.waitForTimeout(800);
    }
  };
  const trip = async () => {
    const door = await find(page, "door");
    expect(door).not.toBeNull();
    await page.mouse.click(door!.x, door!.y);
    await arrived(page, "room");
    await page.waitForTimeout(500);
    await probe(page, "back");
    await arrived(page, "home");
    await page.waitForTimeout(500);
  };
  const homeBefore = await textureMiB(page);
  // two trips first: the room is built once, and the page's heap takes one step up early on (a plain room ⇄ home
  // switch does the same); both are expected
  await trip();
  await trip();
  await gc();
  const before = { mem: await probe<Mem>(page, "mem"), tex: await textureMiB(page) };
  await page.evaluate(() => ((window as unknown as Win).__gaps = []));
  for (let i = 0; i < 5; i++) await trip();
  await gc();
  const after = { mem: await probe<Mem>(page, "mem"), tex: await textureMiB(page) };
  const gaps = await page.evaluate(() => (window as unknown as Win).__gaps.slice().sort((a, b) => b - a));
  console.log(`portal: home ${homeBefore} MiB at start; before`, JSON.stringify(before), "after", JSON.stringify(after));
  console.log(`portal: frames ${gaps.length}, longest ${gaps.slice(0, 5).map((g) => g.toFixed(1)).join(" ")} ms, over 20 ms: ${gaps.filter((g) => g > 20).length}`);
  expect(errors).toEqual([]);
  // the portal's pictures leave the GPU after every trip: five more trips add nothing (the first one builds the room,
  // whose pictures stay, as on any way into it)
  expect(after.tex).toBeLessThanOrEqual(before.tex + 0.01);
  expect(after.mem.sprites).toBeLessThanOrEqual(before.mem.sprites + 20);
  expect(after.mem.atlas.pages).toBeLessThanOrEqual(before.mem.atlas.pages);
  if (before.mem.heapMiB > 0) expect(after.mem.heapMiB).toBeLessThan(before.mem.heapMiB * 1.15 + 2);
});

test("a tap on the door while the way back still plays is ignored", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await open(page, "q=low&keys=99");
  await page.waitForTimeout(3000);
  const door = await find(page, "door");
  expect(door).not.toBeNull();
  await page.mouse.click(door!.x, door!.y);
  await arrived(page, "room");
  await probe(page, "back");
  // the home is named at once, the tunnel still plays: the player taps where the door is (a trip started now would
  // wait for a room the busy navigation refuses)
  await expect.poll(() => scene(page)).toBe("home");
  expect(await busy(page)).toBe(true);
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(door!.x, door!.y);
    await page.waitForTimeout(150);
  }
  await arrived(page, "home");
  // nothing was started: no trip is left on the screen, and the next tap takes the player in as usual
  await page.waitForTimeout(4000);
  expect(await find(page, "portal")).toBeNull();
  expect(await scene(page)).toBe("home");
  const again = await find(page, "door");
  await page.mouse.click(again!.x, again!.y);
  await arrived(page, "room");
  expect(errors).toEqual([]);
});
