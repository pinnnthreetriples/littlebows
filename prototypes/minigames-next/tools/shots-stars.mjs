// Screenshots of the profile's «ЗВЁЗДЫ» block for the owner: node tools/shots-stars.mjs <out dir> <name>=<query> ...
// (against the dev server on :5186; each at 390 and 320 wide)
import { chromium } from "playwright";
import { GL_ARGS } from "./gl.mjs";

const [dir, ...shots] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined, args: GL_ARGS });
for (const w of [390, 320]) {
  const page = await b.newPage({ viewport: { width: w, height: w === 390 ? 844 : 700 }, deviceScaleFactor: 2 });
  for (const s of shots) {
    const [name, q] = s.split(/=(.*)/s);
    await page.goto(`http://127.0.0.1:5186/index.html?demo&open=profile&intro=0&${q}`);
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `${dir}/${name}-${w}.png` });
  }
  await page.close();
}
await b.close();
