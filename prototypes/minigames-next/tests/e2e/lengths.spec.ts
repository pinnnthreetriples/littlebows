// Long words on every screen in all twelve languages (the home has its own check: matrix.spec.ts). On the 390 × 844 phone and
// the smallest window, each language sees the screens a player sees (the ways to them: screens.ts); every text there must keep the
// game's own rule (design/tokens.ts `legible`): whole on the screen, 12 px at least, never squeezed harder than `legible.squeeze`.
// LENGTHS_OUT=<folder> also writes every text's numbers and a picture of each screen there (for a review).
import { appendFileSync, mkdirSync } from "node:fs";
import { test, expect } from "./fast";
import { clashes, texts, type TextReport } from "./helpers";
import { screen } from "./screens";
import { legible } from "../../src/design/tokens";
import { MESSAGES, type Lang } from "./langs";

const LANGS = (process.env.PW_LANGS?.split(",") ?? Object.keys(MESSAGES)) as Lang[];
const SIZES: [number, number][] = [[390, 844], [320, 480]];
const OUT = process.env.LENGTHS_OUT;
if (OUT) mkdirSync(OUT, { recursive: true });

const WORDY = [
  "win-video", "win-tries", "win-discount", "win-miss", "shop", "pay", "pay-short", "pay-sure", "offer", "profile", "topup", "wheel-stars", "almost-3", "almost-22",
  "deck", "deck-summary", "room", "room-lure", "room-no-key", "trio",
];

for (const lang of LANGS)
  for (const [w, h] of SIZES)
    for (const id of WORDY)
      test(`${id} ${lang} ${w}x${h}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await screen(id).reach(page, { lang, q: "q=low" });
        // the screen under an open sheet has its own turn
        const shown = async () => {
          const all = await texts(page);
          return all.filter((x) => x.layer === Math.max(...all.map((y) => y.layer)));
        };
        const t = await shown();
        if (OUT) {
          await page.screenshot({ path: `${OUT}/${id}-${lang}-${w}x${h}.png` });
          appendFileSync(`${OUT}/texts.jsonl`, t.map((x) => JSON.stringify({ screen: id, lang, size: `${w}x${h}`, ...x })).join("\n") + "\n");
        }
        const broken = (x: TextReport) => x.off || x.over > 0.5 || x.px < legible.px || x.squeeze < legible.squeeze;
        const faults = (list: TextReport[]) => [...list.filter(broken).map((x) => `${x.text} ${x.px}px ×${x.squeeze}${x.over ? ` ${x.over} px too long` : ""}${x.off ? " off the screen" : ""}`), ...clashes(list)];
        // a word that pops in is small for a moment (the tags on a card the hint's hand drags), on a slow machine a long one: a fault
        // is there in every look
        let stay = faults(t);
        for (let i = 0; i < 6 && stay.some((f) => !f.includes("«")); i++) {
          await page.waitForTimeout(700);
          const names = new Set((await shown()).filter(broken).map((x) => x.text));
          stay = stay.filter((f) => f.includes("«") || [...names].some((n) => f.includes(n)));
        }
        expect(stay, "texts cut, too long, on each other, under 12 px or squeezed too hard").toEqual([]);
      });
