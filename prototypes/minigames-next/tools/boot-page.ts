// Writes the loading screen into index.html (dev and build): its CSS and markup (src/design/boot-css.ts) and its
// script (src/boot/loader.js) with the numbers of src/design/parts/boot.ts. Inline, so the first
// thing the phone draws is the scene and not an empty page; the bot allows the script by its hash (webapp/static_files.py).
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { bootBulbs, bootCss, bootHtml } from "../src/design/boot-css";
import { bootLook as B } from "../src/design/parts/boot";
import { backdropLook } from "../src/design/parts/backdrop";

export function bootPage(): Plugin {
  const script = (): string => {
    const St = backdropLook.stage;
    const data = {
      art: "./assets/home/", w: B.pic.w, h: B.pic.h, overscan: St.overscan, anchorY: St.anchorY, below: St.below, focusY: B.focusY,
      steps: B.steps, creep: B.creep, from: B.shade.from, to: B.shade.to, bulbs: bootBulbs.map((b) => b.at), holdMs: B.end.holdMs, fadeMs: B.end.fadeS * 1000,
    };
    const js = readFileSync(new URL("../src/boot/loader.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    // the comments and the indents stay here: the page carries only the code
    const code = js.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//")).join("\n");
    return code.replace("__BOOT__", () => JSON.stringify(data));
  };
  return {
    name: "lb-boot-page",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // the lab's pages have no loading screen: their html has neither mark
        return html
          .replace("<!--boot-css-->", () => `<style>${bootCss()}</style>`)
          .replace("<!--boot-->", () => `${bootHtml()}<script>${script()}</script>`);
      },
    },
  };
}
