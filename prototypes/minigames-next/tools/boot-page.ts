// Writes the loading screen into index.html (dev and build): its CSS and markup (src/design/boot-css.ts) and its
// scripts (src/boot/place.js, turn.js, loader.js) with the numbers of src/design/parts/boot.ts. Inline, so the first
// thing the phone draws is the scene and not an empty page; the bot allows the script by its hash (webapp/static_files.py).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { assetList, bundleFiles, picFiles } from "./asset-list";
import { bootCss, bootHtml } from "../src/design/boot-css";
import { turnCss, turnHtml } from "../src/design/turn-css";
import { bootLook as B } from "../src/design/parts/boot";
import { backdropLook } from "../src/design/parts/backdrop";
import { homeLook } from "../src/design/parts/home";
import { pedestalLook } from "../src/design/parts/pedestal";
import { shellLook } from "../src/design/parts/shell";
import { wheelLook } from "../src/design/parts/wheel";
import { grid, hex, quality, role } from "../src/design/tokens";
import ar from "../src/i18n/ar";
import de from "../src/i18n/de";
import en from "../src/i18n/en";
import es from "../src/i18n/es";
import fr from "../src/i18n/fr";
import it from "../src/i18n/it";
import nl from "../src/i18n/nl";
import pl from "../src/i18n/pl";
import pt from "../src/i18n/pt";
import { ru } from "../src/i18n/ru";
import tr from "../src/i18n/tr";
import uk from "../src/i18n/uk";

/** what the loading screen says when the game does not come: its title, the advice, the button; and what a device on its side is asked
 *  (src/boot/turn.js); by language */
const LANGS = { ar, de, en, es, fr, it, nl, pl, pt, ru, tr, uk };
const SAY = Object.fromEntries(Object.entries(LANGS).map(([l, m]) => [l, [m["down.boot"], m["net.check"], m["net.retry"], m["down.turn"]]]));

// the comments and the indents stay here: the page carries only the code
const code = (file: string): string => readFileSync(new URL(`../src/boot/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")
  .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//")).join("\n");

/** The numbers this build lays the home's scene out by, as a short mark: the loading screen believes the scene's place it kept
 * only from a build with the same ones (src/boot/loader.js `kept`). */
const look = (): string => createHash("sha256").update(JSON.stringify(placeData())).digest("hex").slice(0, 12);

/** The numbers `scenePlace` of src/boot/place.js counts by: the picture's, the window's and the home's own. */
export function placeData() {
  const St = backdropLook.stage, L = shellLook.layout;
  const { homeK, pointerUp, colMax, gap, cardGap, bottomInset, bottomExtra, heroMin, refW, refH, floorK, shortH, cardMin, cardMinShort, cardMax, cardShare, wheelY, bdLift } = homeLook.comp;
  return {
    w: B.pic.w, h: B.pic.h, overscan: St.overscan, anchorY: St.anchorY, below: St.below, arch: St.arch,
    splitFrom: L.splitFrom, gameMin: L.gameMin, inset: L.inset, air: L.air, panel: L.panel, lowBelow: grid.lowBelow, narrowBelow: grid.narrowBelow, margin: grid.margin, marginNarrow: grid.marginNarrow, gutter: grid.gutter,
    // the wheel's outline as scenes/homeFit.ts has it (`SHAPE`)
    wheel: { rim: wheelLook.geometry.ro, crown: pointerUp / homeK, foot: pedestalLook.layout.footBelowRim, footLow: wheelLook.beside.footLow, grow: homeLook.camera.tense },
    home: {
      colMax, gap, cardGap, bottomInset, bottomExtra, heroMin, refW, refH, floorK, shortH, cardMin, cardMinShort, cardMax, cardShare, wheelY, bdLift,
      barH: homeLook.starsChip.h, tickerH: homeLook.tickerBar.h, plateH: homeLook.offerBar.h, peek: homeLook.panel.peek,
    },
  };
}

export function bootPage(): Plugin {
  const script = (): string => {
    // the pictures the loading screen shows, by the names their files carry now (content hashes: tools/build-assets.mjs)
    const list = assetList();
    const pics = Object.fromEntries([...bootHtml().matchAll(/data-p="([^"]+)"/g)].map((m) => [m[1], picFiles(list, m[1])]));
    const data = {
      // what src/main.ts loads before the home: asked at once (loader.js)
      art: "./assets/", ahead: bundleFiles(list, ["core", "wheel", "home"]), pics, soft: quality.low.soft, ...placeData(), wholeTop: B.wholeTop,
      stuckS: B.stuck.afterS, againMs: B.stuck.againMs, tickMs: 1000, say: SAY,
      steps: B.steps, creep: B.creep, dark0: B.dark.from, darkCap: B.dark.atCap, chaseMs: B.chase.ms, cap: B.chase.cap, catchMs: B.chase.catchMs, fast: B.chase.fast, slowRate: B.chase.slow, aheadShare: B.chase.ahead, artWaitMs: B.chase.artWaitMs, bulbMs: B.bulb.everyMs, popMs: B.bulb.popS * 1000, popFrom: B.bulb.popFrom, halo: B.bulb.halo, haloMs: B.bulb.haloS * 1000, holdMs: B.end.holdMs, litMs: B.end.litMs, key: B.keep.key, near: B.keep.near, far: B.keep.far, sheetW: B.sheetW, v: look(), fadeMs: B.end.fadeS * 1000,
    };
    return code("loader.js").replace("__PLACE__;", () => code("place.js")).replace("__TURN__;", () => code("turn.js")).replace("__BOOT__", () => JSON.stringify(data));
  };
  return {
    name: "lb-boot-page",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // the lab's pages have no loading screen: their html has neither mark
        return html
          // the first script: it keeps the errors from the first moment until the reports start (src/boot/early.js)
          .replace("<!--early-->", () => `<script>${code("early.js")}</script>`)
          // the page's and Telegram's bars' colour, before any script of the game (design/tokens.ts role.pageBg)
          .replace(/__PAGE_BG__/g, () => hex(role.pageBg))
          .replace("<!--boot-css-->", () => `<style>${bootCss()}\n${turnCss()}</style>`)
          .replace("<!--boot-->", () => `${bootHtml()}${turnHtml()}<script>${script()}</script>`);
      },
    },
  };
}
