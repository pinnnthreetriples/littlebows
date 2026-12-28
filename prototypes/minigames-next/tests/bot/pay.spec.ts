// Paying with Stars (contract C6, rows "Stars purchase (pay())", "openInvoice → failed, or missing" and "Purchase
// toast": no number in it).
// No real payment: the invoice link is a fake one and openInvoice is the fake Telegram's.
import { test, expect, type Page } from "@playwright/test";
import { BILL, INVOICE_URL, TEN, TOPUP, home, installTelegram, json, mockServer, openGame, settle, stateBody, tapText, texts, tgCalls, toasts, watch, type TgOptions } from "./tg";

/** the top-up's pay button: the word «ОПЛАТИТЬ» (the chosen pack's amount hangs on a tag under it) */
const PAY = /^Оплатить$/;

/** Opens the game, the profile (through the probe), «ПОПОЛНИТЬ», and taps «ОПЛАТИТЬ». */
async function topUp(page: Page, invoice: TgOptions["invoice"]): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page, { invoice });
  await mockServer(page, stateBody({ topup: TOPUP }));
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL, id: BILL }));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, PAY);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  return w;
}

const linkedCheck = async (page: Page) => expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
const linked = async (page: Page) => (await tgCalls(page)).some((c) => c[0] === "openTelegramLink" && c[1] === INVOICE_URL);

const BOTH = ["stars", "cryptobot"];
const WORDS = { stars: /^Звёздами$/, crypto: /^Крипто$/ };
const shown = async (page: Page) => (await texts(page)).filter((t) => !t.off).map((t) => t.text.replace(/\s+/g, " "));
const visible = async (page: Page, re: RegExp) => (await shown(page)).some((t) => re.test(t));
const goProfile = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
const back = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { back(): void } }).__probe.back());

/** where the open sheet's cross stands; null when it is not shown */
const cross = (page: Page) => page.evaluate(() => {
  type Node = { label?: string; visible: boolean; children?: Node[]; getGlobalPosition(): { x: number; y: number } };
  const walk = (n: Node, l: string): Node | null => (!n.visible ? null : n.label === l ? n : (n.children ?? []).map((c) => walk(c, l)).find(Boolean) ?? null);
  const sheets = walk((window as unknown as { __probe: { stage(): Node } }).__probe.stage(), "sheets");
  const p = sheets && walk(sheets, "sheetClose")?.getGlobalPosition();
  return p ? { x: p.x, y: p.y } : null;
});

/** the two screens that pay: «ПОПОЛНИТЬ» of the profile, while the owner has it open (its request, the amount it asks for, a pack picked and
 *  the button that pays), and «ПОПЫТКИ» of the tries chip, where a tap on a pack pays */
const SCREENS = {
  topup: {
    path: "/api/wallet/topup",
    reply: { url: INVOICE_URL, id: BILL },
    open: async (page: Page) => {
      await goProfile(page);
      await tapText(page, /^ПОПОЛНИТЬ$/);
    },
    pickOther: (page: Page) => tapText(page, /^500$/),
    pay: PAY,
  },
  shop: {
    path: "/api/tries/buy",
    reply: { url: INVOICE_URL, id: BILL, method: "stars" },
    open: (page: Page) => page.mouse.click(367, 37),
    pickOther: null,
    pay: TEN,
  },
} as const;

async function payScreen(page: Page, screen: keyof typeof SCREENS, methods: string[] = BOTH, other = false) {
  const w = watch(page), S = SCREENS[screen];
  await installTelegram(page, { invoice: "paid" });
  const state = stateBody({ topup: TOPUP });
  state.tries.methods = methods;
  await mockServer(page, state);
  await page.route(`**${S.path}`, (r) => json(r, S.reply));
  await openGame(page);
  await home(page);
  await S.open(page);
  // the sheet comes up first: its packs and its button stand still before one is tapped
  await page.waitForTimeout(300);
  await settle(page);
  if (other && S.pickOther) {
    await S.pickOther(page);
    await settle(page);
  }
  await tapText(page, S.pay);
  return w;
}

for (const screen of ["topup", "shop"] as const) {
  const S = SCREENS[screen];
  test(`${screen}: with both ways on, the button opens the pay window and asks the server nothing`, async ({ page }) => {
    const w = await payScreen(page, screen);
    await expect.poll(() => visible(page, WORDS.crypto), { timeout: 10_000 }).toBe(true);
    // The rows enter one after another. Check both together once the second has appeared.
    await expect.poll(() => visible(page, WORDS.stars), { timeout: 10_000 }).toBe(true);
    expect(await visible(page, WORDS.crypto)).toBe(true);
    // the cross is the way back, there is no «НАЗАД» button (owner 2026-12-16)
    expect(await cross(page)).not.toBeNull();
    expect(await visible(page, /^НАЗАД$/)).toBe(false);
    // stars only: no sum in money on the window
    expect((await shown(page)).filter((t) => /[₽$€]/.test(t))).toEqual([]);
    expect(w.count(S.path)).toBe(0);
  });

  for (const [way, method] of [["stars", "stars"], ["crypto", "cryptobot"]] as const)
    test(`${screen}: «${way}» in the window sends method ${method} once, even on a double tap`, async ({ page }) => {
      const w = await payScreen(page, screen);
      await expect.poll(() => visible(page, WORDS[way]), { timeout: 10_000 }).toBe(true);
      const row = (await texts(page)).find((t) => WORDS[way].test(t.text.replace(/\s+/g, " ")) && !t.off)!;
      const x = row.x + row.w / 2, y = row.y + row.h / 2;
      await page.mouse.click(x, y);
      await page.mouse.click(x, y);
      await expect.poll(() => w.count(S.path), { timeout: 10_000 }).toBeGreaterThan(0);
      await page.waitForTimeout(1500);
      expect(w.of(S.path).map((h) => h.body?.method)).toEqual([method]);
      // the owner's statistics know the screen it was asked for from
      expect(w.of(S.path)[0].body?.place).toBe(screen === "topup" ? "profile" : "home");
    });

  for (const how of ["the cross", "Telegram's Back"] as const)
    test(`${screen}: ${how} returns to the same sheet with the pack still picked, and sends nothing`, async ({ page }) => {
      const w = await payScreen(page, screen, BOTH, true);
      await expect.poll(() => visible(page, WORDS.crypto), { timeout: 10_000 }).toBe(true);
      if (how === "the cross") {
        await settle(page);
        const b = (await cross(page))!;
        await page.mouse.click(b.x, b.y);
      } else await back(page);
      // the sheet's own button is on the screen again and the window is gone
      await expect.poll(() => visible(page, S.pay), { timeout: 10_000 }).toBe(true);
      expect(await visible(page, WORDS.crypto)).toBe(false);
      expect(await cross(page), "the sheet has its cross").not.toBeNull();
      expect(w.count(S.path), "nothing is sent by going back").toBe(0);
      // the pack picked before the trip is the one asked for after it; the sheet grows back to its height first, its button moving with it
      await settle(page);
      await tapText(page, S.pay);
      // the window's rows come in one after another: tapped once both words stand still
      await expect.poll(() => visible(page, WORDS.crypto), { timeout: 20_000 }).toBe(true);
      await settle(page);
      await tapText(page, WORDS.stars);
      await expect.poll(() => w.count(S.path), { timeout: 10_000 }).toBe(1);
      expect(Object.values(w.of(S.path)[0].body ?? {})).toContain(screen === "topup" ? 500 : 10);
    });

  test(`${screen}: with one way on there is no window, the button goes straight to it`, async ({ page }) => {
    const w = await payScreen(page, screen, ["cryptobot"]);
    await expect.poll(() => w.count(S.path), { timeout: 10_000 }).toBe(1);
    expect(w.of(S.path)[0].body?.method).toBe("cryptobot");
    expect(await visible(page, WORDS.crypto)).toBe(false);
    await linkedCheck(page);
  });
}
test("openInvoice reports «failed»: the invoice is opened as a Telegram link instead", async ({ page }) => {
  await topUp(page, "failed");
  await expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
});

test("openInvoice is missing (old client): the invoice is opened as a Telegram link", async ({ page }) => {
  await topUp(page, null);
  await expect.poll(() => linked(page), { timeout: 10_000 }).toBe(true);
});

test("openInvoice reports «pending»: the balance is polled (/api/state several times)", async ({ page }) => {
  const w = await topUp(page, "pending");
  const before = w.count("/api/state");
  // ~8 reads over ~15 s while the balance does not change (it never does here)
  await expect.poll(() => w.count("/api/state") - before, { timeout: 16_000 }).toBeGreaterThanOrEqual(5);
});

test("a paid pack of tries: the purchase toast has no number in it", async ({ page }) => {
  const w = watch(page);
  let paid = false;
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page);
  // the server settles the payment: the next state reads give the bought tries
  await page.route("**/api/state", (r) => json(r, { ...stateBody(paid ? { tries: 7 } : {}), settled: paid ? [BILL] : [] }));
  await page.route("**/api/tries/buy", (r) => ((paid = true), json(r, { url: INVOICE_URL, id: BILL, method: "stars" })));
  await openGame(page);
  await home(page);
  // the tries chip (top right; its place on a 390×844 screen, as tests/e2e/nav.spec.ts) → «ПОПЫТКИ»; a tap on a pack pays
  await page.mouse.click(367, 37);
  await tapText(page, TEN);
  await expect.poll(() => w.count("/api/tries/buy"), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15_000, message: "a purchase toast" }).toBeGreaterThan(0);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
  // first «Оплата прошла, начисляем…», and that it came only once the server says so
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 15_000 }).toMatch(/начисляем.*Оплачено/);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
});

test("a paid Stars top-up: the purchase toast has no number in it", async ({ page }) => {
  let paid = false;
  await installTelegram(page, { invoice: "paid" });
  await mockServer(page);
  await page.route("**/api/state", (r) => json(r, { ...stateBody({ topup: TOPUP, wallet: { play: paid ? 100 : 0, out: 30 } }), settled: paid ? [BILL] : [] }));
  await page.route("**/api/wallet/topup", (r) => ((paid = true), json(r, { url: INVOICE_URL, id: BILL })));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, PAY);
  await expect.poll(async () => (await toasts(page)).length, { timeout: 15_000, message: "a purchase toast" }).toBeGreaterThan(0);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
  // first «Оплата прошла, начисляем…», and that it came only once the server says so
  await expect.poll(async () => (await toasts(page)).join(" | "), { timeout: 15_000 }).toMatch(/начисляем.*Оплачено/);
  expect((await toasts(page)).filter((t) => /\d/.test(t)), "a number in the purchase toast").toEqual([]);
});
