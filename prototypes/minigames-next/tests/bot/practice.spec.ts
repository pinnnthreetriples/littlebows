// «👑 Режим владельца» (owner 2026-12-18): the owner spins the real wheel on the page alone. Nothing of a play reaches the
// server while it is on — that is the safety it promises: no try spent, no prize given, nothing counted. A player who sets
// the same switch on his device gets the real game: the page asks the server for every play as always.
import { test, expect, type Page } from "@playwright/test";
import { adminServer } from "./owner";
import { home, installTelegram, json, mockServer, openGame, settle, spinOnce, stateBody, texts, watch } from "./tg";

interface Show { asked: boolean; wheel: { x: number; y: number }; pickAt: { x: number; y: number }; pick: number; under: number }
const show = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { hook(n: string): Show | undefined } }).__probe.hook("spinShow"));
const practiceOn = (page: Page) => page.addInitScript(() => localStorage.setItem("lbPractice", "1"));
const WIN = /^(ВИДЕО!|ПОПЫТКИ!|СКИДКА|НЕ ПОВЕЗЛО)$/;

test("practice: the owner picks a sector, the wheel stops on it, and no play, spin or chest reaches the server", async ({ page }) => {
  const w = watch(page);
  await practiceOn(page);
  await adminServer(page, stateBody({ admin: true, tries: 0, stars: 0, free: false }));
  await page.route("**/api/admin/practice", (r) => json(r, { peeks: [], chest_price: 120, video_stars: 60 }));
  await openGame(page);
  await home(page);
  expect((await texts(page)).some((t) => /РЕЖИМ ВЛАДЕЛЬЦА/.test(t.text)), "the owner's tag over the home").toBe(true);
  expect(w.count("/api/admin/practice"), "the pieces and the price are asked for").toBeGreaterThan(0);
  // into the game; a tap on the glass picks the sector under the pointer
  await page.mouse.click(195, 376);
  await expect.poll(async () => (await texts(page)).some((t) => t.text === "КОСТИ"), { timeout: 15_000 }).toBe(false);
  // a tap during the game's entrance is not a pick yet (the wheel is busy coming in): tap again until it takes, as spinOnce
  let s = (await show(page))!;
  for (let i = 0; i < 8 && s.pick < 0; i++) {
    await settle(page);
    s = (await show(page))!;
    await page.mouse.click(s.pickAt.x, s.pickAt.y);
    await expect.poll(async () => (await show(page))?.pick, { timeout: 2_000 }).toBeGreaterThanOrEqual(0).catch(() => undefined);
    s = (await show(page))!;
  }
  expect(s.pick, "the tapped sector is picked").toBeGreaterThanOrEqual(0);
  expect(s.pick, "the picked sector is the one under the finger").toBe(s.under);
  const picked = s.pick;
  // the ruby spins it, with no try and no stars on the account
  await page.mouse.click(s.wheel.x, s.wheel.y);
  await expect.poll(async () => (await texts(page)).some((t) => WIN.test(t.text)), { timeout: 30_000, message: "the win window" }).toBe(true);
  expect((await show(page))?.under, "the wheel stopped on the picked sector").toBe(picked);
  for (const path of ["/api/play", "/api/play/shown", "/api/play/chest", "/api/play/choose", "/api/room/spin", "/api/room/enter"])
    expect(w.count(path), `${path} is never asked in practice`).toBe(0);
  expect(w.api.filter((h) => h.method !== "GET").map((h) => h.path), "no request that changes anything").toEqual([]);
});

test("practice: a player who sets the switch on his device plays for real (the server is asked for the play)", async ({ page }) => {
  const w = watch(page);
  await practiceOn(page);
  await installTelegram(page);
  await mockServer(page, stateBody({ tries: 3 }));
  await openGame(page);
  await home(page);
  expect((await texts(page)).some((t) => /РЕЖИМ ВЛАДЕЛЬЦА/.test(t.text)), "no owner's tag for a player").toBe(false);
  await spinOnce(page, () => w.count("/api/play") > 0);
  expect(w.count("/api/admin/practice"), "a player never asks the owner's endpoint").toBe(0);
});
