import type { Page } from "@playwright/test";

export interface TextReport { text: string; x: number; y: number; w: number; h: number; squeeze: number; px: number; off: boolean }

/** Opens the game in demo mode and waits for the first scene. */
export async function open(page: Page, query: string): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // a failed load is reported by its address (the console line alone does not say which); the browser's own
  // favicon request is not ours
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && !r.url().endsWith("favicon.ico") && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(`index.html?demo&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready") || !!document.body.dataset.error, null, { timeout: 60_000 });
  const err = await page.evaluate(() => document.body.dataset.error ?? "");
  if (err) errors.push(err);
  // the entrance plays ~2.5 s
  await page.waitForTimeout(3000);
  return errors;
}

export const texts = (page: Page) => page.evaluate(() => (window as unknown as { __probe: { texts(): TextReport[] } }).__probe.texts());
export const probe = <T>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as { __probe: Record<string, (...x: unknown[]) => unknown> }).__probe[f as string](...(a as unknown[])), [fn, args] as const) as Promise<T>;
