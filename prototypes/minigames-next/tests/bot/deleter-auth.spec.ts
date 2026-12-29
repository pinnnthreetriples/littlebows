// E2E tests for the main admin's deleter account block in the «ПРЕВЬЮ» tab (screens/editor/peeks.ts & deleterAuth.ts).
import { expect, test, type Page } from "@playwright/test";
import { adminServer, openEditor, shows } from "./owner";
import { deleterServer, peekServer, type DeleterMockOptions } from "./peekServer";
import { home, openGame, settle, tapText, tgBack } from "./tg";

async function openPeeksTab(page: Page, opts: DeleterMockOptions = {}) {
  await adminServer(page);
  await peekServer(page);
  const dl = await deleterServer(page, opts);
  await openGame(page);
  await home(page);
  await openEditor(page);
  await tapText(page, /^ПРЕВЬЮ$/);
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/), { timeout: 15_000 }).toBe(true);
  await settle(page);
  return dl;
}

test("phone -> code -> 2FA password login flow connects the account", async ({ page }) => {
  const dl = await openPeeksTab(page, { source: "none", needs2fa: true, channelOk: true });
  await expect.poll(() => shows(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/);

  const phoneInput = page.locator("input[type='tel']");
  await expect(phoneInput).toBeVisible();
  await expect(phoneInput).toHaveAttribute("inputmode", "tel");
  await expect(phoneInput).toHaveAttribute("autocomplete", "off");
  await phoneInput.fill("+79991234567");
  await page.getByRole("button", { name: "ОТПРАВИТЬ КОД" }).click();

  const codeInput = page.locator("input[inputmode='numeric']");
  await expect(codeInput).toBeVisible();
  await expect(codeInput).toHaveAttribute("type", "text");
  await expect(codeInput).toHaveAttribute("autocomplete", "one-time-code");
  await codeInput.fill("12345");
  await page.getByRole("button", { name: "ПОДТВЕРДИТЬ КОД" }).click();

  const passInput = page.locator("input[type='password']");
  await expect(passInput).toBeVisible();
  await expect(passInput).toHaveAttribute("autocomplete", "off");
  await passInput.fill("my-2fa-secret");
  await page.getByRole("button", { name: "ВОЙТИ" }).click();

  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await expect.poll(() => shows(page, /^@tech_acc$/), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => shows(page, /^Есть права$/), { timeout: 10_000 }).toBe(true);
  expect(dl.calls.map((c) => `${c.method} ${new URL(`http://x${c.path}`).pathname}`)).toContain("POST /api/admin/deleter/start");
  expect(dl.calls.map((c) => `${c.method} ${new URL(`http://x${c.path}`).pathname}`)).toContain("POST /api/admin/deleter/verify");
  expect(dl.calls.map((c) => `${c.method} ${new URL(`http://x${c.path}`).pathname}`)).toContain("POST /api/admin/deleter/password");
});

test("resuming a pending code step opens at code input and keeps pending when closed with Telegram's Back", async ({ page }) => {
  const dl = await openPeeksTab(page, {
    source: "none",
    pending: { step: "code", phone_mask: "+7 •••• 4567", expires_in: 240 },
    needs2fa: false,
  });
  await expect.poll(() => shows(page, /^ПРОДОЛЖИТЬ ВХОД$/), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^ПРОДОЛЖИТЬ ВХОД$/);

  const codeInput = page.locator("input[inputmode='numeric']");
  await expect(codeInput).toBeVisible();
  await expect(page.getByRole("button", { name: "ОТМЕНИТЬ ВХОД" })).toBeVisible();

  // Leaving the sheet keeps the pending login.
  await expect(page.locator(".dm-head .dm-icon")).toHaveCount(0);
  await tgBack(page);
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  expect(dl.calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);

  // Resume again and complete login
  await tapText(page, /^ПРОДОЛЖИТЬ ВХОД$/);
  await expect(page.locator("input[inputmode='numeric']")).toBeVisible();
  await page.locator("input[inputmode='numeric']").fill("54321");
  await page.getByRole("button", { name: "ПОДТВЕРДИТЬ КОД" }).click();
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await expect.poll(() => shows(page, /^@tech_acc$/), { timeout: 10_000 }).toBe(true);
});

test("checking rights updates channel status", async ({ page }) => {
  const dl = await openPeeksTab(page, {
    source: "db",
    channelOk: false,
    channelCode: "no_rights",
    channelMessage: "Нет права на удаление сообщений.",
    account: {
      tg_user_id: 123456789,
      username: "tech_acc",
      name: "Tech Account",
      phone_mask: "+7 •••• 1234",
      connected_at: "2026-12-28T01:00:00Z",
      last_error: "",
    },
  });
  await expect.poll(() => shows(page, /^Нет прав на удаление$/), { timeout: 10_000 }).toBe(true);
  dl.state.channelOk = true;
  dl.state.channelCode = "ok";
  dl.state.channelMessage = "";
  await tapText(page, /^ПРОВЕРИТЬ ПРАВА$/);
  await expect.poll(() => shows(page, /^Есть права$/), { timeout: 10_000 }).toBe(true);
});

test("disconnecting asks confirmation and clears account", async ({ page }) => {
  const dl = await openPeeksTab(page, {
    source: "db",
    channelOk: true,
    account: {
      tg_user_id: 123456789,
      username: "tech_acc",
      name: "Tech Account",
      phone_mask: "+7 •••• 1234",
      connected_at: "2026-12-28T01:00:00Z",
      last_error: "",
    },
  });
  await expect.poll(() => shows(page, /^ОТКЛЮЧИТЬ АККАУНТ$/), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^ОТКЛЮЧИТЬ АККАУНТ$/);
  await expect(page.getByRole("button", { name: "ОТКЛЮЧИТЬ" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ОТМЕНА" })).toBeVisible();

  // Cancel keeps account
  await page.getByRole("button", { name: "ОТМЕНА" }).click();
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  expect(dl.calls.some((c) => c.method === "DELETE")).toBe(false);

  // Confirm deletes account
  await tapText(page, /^ОТКЛЮЧИТЬ АККАУНТ$/);
  await page.getByRole("button", { name: "ОТКЛЮЧИТЬ" }).click();
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await expect.poll(() => shows(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/), { timeout: 10_000 }).toBe(true);
  expect(dl.calls.some((c) => c.method === "DELETE")).toBe(true);
});

test("deleter block is completely hidden when main_admin is false", async ({ page }) => {
  await openPeeksTab(page, { mainAdmin: false, source: "none" });
  expect(await shows(page, /АККАУНТ ДЛЯ УДАЛЕНИЯ/)).toBe(false);
  expect(await shows(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/)).toBe(false);
});

test("source env with bad_session still shows connect button and connects", async ({ page }) => {
  await openPeeksTab(page, {
    source: "env",
    channelOk: false,
    channelCode: "bad_session",
    channelMessage: "Не удалось расшифровать сохранённую сессию. Подключи аккаунт заново.",
    needs2fa: false,
  });
  await expect.poll(() => shows(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^ПОДКЛЮЧИТЬ АККАУНТ$/);
  await page.locator("input[type='tel']").fill("+79991234567");
  await page.getByRole("button", { name: "ОТПРАВИТЬ КОД" }).click();
  await page.locator("input[inputmode='numeric']").fill("12345");
  await page.getByRole("button", { name: "ПОДТВЕРДИТЬ КОД" }).click();
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await expect.poll(() => shows(page, /^@tech_acc$/), { timeout: 10_000 }).toBe(true);
});

test("verify 502 after server connected recovers via syncServerState", async ({ page }) => {
  await openPeeksTab(page, {
    source: "none",
    pending: { step: "code", phone_mask: "+7 •••• 4567", expires_in: 240 },
    verify502AfterConnect: true,
  });
  await expect.poll(() => shows(page, /^ПРОДОЛЖИТЬ ВХОД$/), { timeout: 10_000 }).toBe(true);
  await tapText(page, /^ПРОДОЛЖИТЬ ВХОД$/);
  await page.locator("input[inputmode='numeric']").fill("12345");
  await page.getByRole("button", { name: "ПОДТВЕРДИТЬ КОД" }).click();
  await expect(page.locator(".dm-sheet")).toHaveCount(0);
  await expect.poll(() => shows(page, /^@tech_acc$/), { timeout: 10_000 }).toBe(true);
});
