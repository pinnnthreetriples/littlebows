// Writes the loading screen into index.html (dev and build): its CSS and markup (src/design/boot-css.ts) and its
// scripts (src/boot/loader.js) with the numbers of src/design/parts/boot.ts. Inline, so the first
// thing the phone draws is the scene and not an empty page; the bot allows the script by its hash (webapp/static_files.py).
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { bootCss, bootHtml } from "../src/design/boot-css";
import { bootLook as B } from "../src/design/parts/boot";
import { backdropLook } from "../src/design/parts/backdrop";

export function bootPage(demo: boolean): Plugin {
  // the bot's page carries only the chosen variant; the demo carries all of them (?boot=1|2|3)
  const vs = demo ? B.variants : [B.variant];
  const script = (): string => {
    const St = backdropLook.stage;
    const data = {
      art: "./assets/home/", w: B.pic.w, h: B.pic.h, overscan: St.overscan, anchorY: St.anchorY, below: St.below, focusY: B.focusY,
      steps: B.steps, creep: B.creep, from: B.shade.from, to: B.shade.to, stage: B.spots.box.w, wide: B.wide.ratio, boot: "./assets/boot/", pick: demo, variants: B.variants.map(String), holdMs: B.end.holdMs, fadeMs: B.end.fadeS * 1000,
    };
    // the comments and the indents stay here: the page carries only the code
    const code = (file: string): string => readFileSync(new URL(`../src/boot/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n")
      .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//")).join("\n");
    return code("loader.js").replace("__BOOT__", () => JSON.stringify(data));
  };
  return {
    name: "lb-boot-page",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        // the lab's pages have no loading screen: their html has neither mark
        return html
          .replace("<!--boot-css-->", () => `<style>${bootCss(vs)}</style>`)
          .replace("<!--boot-->", () => `${bootHtml(vs)}<script>${script()}</script>`);
      },
    },
  };
}
