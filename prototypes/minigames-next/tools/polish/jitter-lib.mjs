// shared helpers of the text-jitter scripts: open the demo on a dev/preview port, slow the game's clock down so that the
// scene keeps MOVING from frame to frame while the browser takes a picture (a frozen clock would show a standing scene), and
// measure every Sticker/Label: the geometry the page reports and the effective screen position Pixi draws the letters at.
import { chromium } from "@playwright/test";
import { GL_ARGS } from "../gl.mjs";

export const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

/** Runs before the page's scripts: every clock the game reads is `real * k` since the last `__setClock(k)` (continuous). */
function clockScript() {
  const real = performance.now.bind(performance);
  const dateNow = Date.now;
  let k = 1, r0 = real(), g0 = r0, d0 = dateNow(), dg0 = d0;
  const game = (r) => g0 + (r - r0) * k;
  performance.now = () => game(real());
  Date.now = () => dg0 + (dateNow() - d0) * k;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => cb(game(t)));
  window.__setClock = (nk) => { const r = real(), d = dateNow(); g0 = game(r); dg0 = dg0 + (d - d0) * k; r0 = r; d0 = d; k = nk; };
}

export async function launch({ port = "5197", query = "q=high", width = 390, height = 844, dpr = 3, settle = 4500 } = {}) {
  const browser = await chromium.launch({ executablePath: CHROME, args: GL_ARGS });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  await ctx.addInitScript(clockScript);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html?demo&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await page.waitForTimeout(settle);
  return { browser, page, errors };
}

/** The game's clock at `k` times real speed from now on (1 = normal). */
export const clock = (page, k) => page.evaluate((x) => window.__setClock(x), k);
/** The game's time now (ms). */
export const gameNow = (page) => page.evaluate(() => performance.now());

/** Every visible Sticker/Label: { id, text, ideal:{x,y}, eff:{x,y}, k, rot } - the first letter's top-left corner in CSS px,
 *  unrounded (ideal) and as the GPU draws it (eff: rounded to a device pixel when the letter has `roundPixels`, as the old code did). */
export function measureAll(page) {
  return page.evaluate(() => {
    const root = window.__probe.stage();
    const res = window.__probe.res ? window.__probe.res() : 2;
    const out = [];
    const isText = (c) => (Array.isArray(c.parts) && "textWidth" in c) || "fontPx" in c;
    const visible = (c) => { for (let p = c; p; p = p.parent) if (!p.visible || p.alpha <= 0.01) return false; return true; };
    const first = (c) => (Array.isArray(c.parts) ? c.parts.find((p) => p.visible) : c.children.flatMap((f) => f.children ?? []).find((p) => p.constructor.name !== "Container") ?? c.children.find((p) => p.constructor.name !== "Container"));
    const walk = (c, path) => {
      if (isText(c)) {
        if (visible(c) && String(c.text ?? "").trim()) {
          const s = first(c);
          if (s) {
            const b = s.getBounds();
            const wt = s.worldTransform;
            const r = s.roundPixels === true;
            out.push({ id: path, text: String(c.text), ideal: { x: b.x, y: b.y }, eff: { x: r ? Math.round(b.x * res) / res : b.x, y: r ? Math.round(b.y * res) / res : b.y }, k: Math.hypot(wt.a, wt.b), rot: Math.abs(wt.b) > 1e-3, round: r });
          }
        }
        return;
      }
      c.children.forEach((ch, i) => walk(ch, `${path}/${ch.label || ch.constructor.name}${i}`));
    };
    walk(root, "");
    return { res, items: out };
  });
}
