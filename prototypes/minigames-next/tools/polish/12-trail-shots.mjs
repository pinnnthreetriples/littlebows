// Polish 12: the rim trail. node tools/polish/12-trail-shots.mjs <port> <outDir> <tag>
// frames of the swipe hint (touch, idle wheel) and of a finger drag (mouse down, a slow arc), cropped to the wheel, one sheet each.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { GL_ARGS } from "../gl.mjs";
const [port, out, tag] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: GL_ARGS });
const hook = (p) => p.evaluate(() => window.__probe.hook("spinShow"));
async function game(touch) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${port}/index.html?demo&q=high&to=3`);
  await p.waitForFunction(() => document.documentElement.classList.contains("ready"), null, { timeout: 60000 });
  await p.waitForTimeout(3000);
  if (touch) await p.touchscreen.tap(195, 376); else await p.mouse.click(195, 376);
  await p.waitForTimeout(3500);
  await p.waitForFunction(() => window.__probe.hook("spinShow")?.camSettled, null, { timeout: 15000 });
  return p;
}
const crop = { x: 0, y: 150, width: 390, height: 460 };
async function sheet(frames, name) {
  const w = 390 * 2, h = 460 * 2, cols = 3, rows = Math.ceil(frames.length / cols);
  await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: "#000" } })
    .composite(frames.map((f, i) => ({ input: f, left: (i % cols) * w, top: Math.floor(i / cols) * h }))).jpeg({ quality: 82 }).toFile(`${out}/${name}.jpg`);
}
// the hint: frames while the hand moves
{
  const p = await game(true);
  const frames = [];
  let hand = false;
  for (let i = 0; i < 120 && frames.length < 9; i++) {
    if (!hand) { await p.waitForTimeout(100); if (!(await hook(p)).hands) continue; await p.waitForTimeout(450); }
    hand = true;
    frames.push(await p.screenshot({ clip: crop }));
  }
  console.log("hint frames", frames.length, hand);
  await sheet(frames, `${tag}-swipe-hint`);
  await p.context().close();
}
// the finger
{
  const p = await game(false);
  const w = await hook(p);
  const R = 158, cx = w.wheel.x, cy = w.wheel.y;
  console.log("wheel", cx, cy);
  const frames = [];
  // the drag runs on the page's own timer (60 Hz, 110 deg/s clockwise) while the shots are taken
  await p.evaluate(([cx, cy, R]) => {
    const el = document.querySelector("canvas");
    const at = (type, deg, buttons) => el.dispatchEvent(new PointerEvent(type, { clientX: cx + R * Math.cos((deg * Math.PI) / 180), clientY: cy + R * Math.sin((deg * Math.PI) / 180), buttons, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true }));
    let d = -150;
    at("pointerdown", d, 1);
    window.__drag = setInterval(() => { d += 2; at("pointermove", d, 1); if (d > 60) { clearInterval(window.__drag); at("pointerup", d, 0); } }, 16);
  }, [cx, cy, R]);
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(150); frames.push(await p.screenshot({ clip: crop })); }
  await sheet(frames, `${tag}-finger-home`);
  await p.context().close();
}
await b.close();
