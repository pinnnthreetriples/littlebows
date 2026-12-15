// A Stars top-up from the profile (contract C6, rows "Stars purchase (pay())" and "openInvoice → failed, or missing").
// No real payment: the invoice link is a fake one and openInvoice is the fake Telegram's.
import { test, expect, type Page } from "@playwright/test";
import { INVOICE_URL, home, installTelegram, json, mockServer, openGame, tapText, tgCalls, watch, type TgOptions } from "./tg";

/** Opens the game, the profile (through the probe), «ПОПОЛНИТЬ», and taps «ОПЛАТИТЬ». */
async function topUp(page: Page, invoice: TgOptions["invoice"]): Promise<ReturnType<typeof watch>> {
  const w = watch(page);
  await installTelegram(page, { invoice });
  await mockServer(page);
  await page.route("**/api/wallet/topup", (r) => json(r, { url: INVOICE_URL }));
  await openGame(page);
  await home(page);
  await page.evaluate(() => (window as unknown as { __probe: { go(id: string): Promise<void> } }).__probe.go("profile"));
  await tapText(page, /^ПОПОЛНИТЬ$/);
  await tapText(page, /^ОПЛАТИТЬ$/);
  await expect.poll(() => w.count("/api/wallet/topup"), { timeout: 10_000 }).toBe(1);
  return w;
}

const linked = async (page: Page) => (await tgCalls(page)).some((c) => c[0] === "openTelegramLink" && c[1] === INVOICE_URL);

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
