// The tab «ПРЕВЬЮ» in the owner's editor: shows summary counts of archive video previews and
// launches the full-screen DOM video preview studio (peekStudio.ts) to browse and cut previews.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { admin, PEEKS_PATH, wording, type PeekCounts, type PeekFilter, type PeeksList } from "../../services/admin";
import { num } from "../../services/i18n";
import { errorBlock, infoRow, noteBlock, textButton, tk, type Block } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";
import { openPeekStudio } from "./peekStudio";

const E = editorLook.px;

export function buildPeeks(width: number, host: Host): Tab {
  let counts: PeekCounts | null = null;
  let err: string | null = null;
  const page = new Page(width, host, draw);

  async function load(): Promise<void> {
    err = null;
    page.render();
    try {
      const data = await admin<PeeksList>("GET", `${PEEKS_PATH}?filter=all`);
      counts = data.counts;
    } catch (e) {
      err = wording(e);
    }
    page.render();
  }

  function centred(w: number, b: Container, h: number): Block {
    const root = new Container({ label: "centred" });
    b.position.set(w / 2, h / 2);
    root.addChild(b);
    return { root, h };
  }

  const launch = (filter: PeekFilter): void =>
    openPeekStudio(filter, (next) => {
      counts = next;
      page.render();
    });

  function draw(col: Column): void {
    const w = page.w;
    if (!counts) {
      if (!err) return void col.put(noteBlock(w, tk("net.loading")));
      col.put(errorBlock(w, err));
      return void col.put(centred(w, textButton(tk("editor.moneyRetry"), "gold", page.tap(() => void load())), E.row.h));
    }
    const c = counts;
    page.group(col, tk("editor.pkTitle"), (g, rw) => {
      g.put(infoRow(rw, tk("editor.pkTotal"), num(c.total)));
      g.put(infoRow(rw, tk("editor.pkManual"), num(c.manual)));
      g.put(infoRow(rw, tk("editor.pkAuto"), num(c.auto)));
      g.put(infoRow(rw, tk("editor.pkMissing"), num(c.missing), c.missing > 0));
      g.put(infoRow(rw, tk("editor.pkOff"), num(c.off)));
    }, { hint: tk("editor.hintPeeks") });

    col.put(centred(w, textButton(tk("editor.pkOpen"), "gold", page.tap(() => launch("all")), { h: E.act.addH, w, rowH: E.act.addH, off: c.total === 0 }), E.act.addH));
    if (c.auto > 0) col.put(centred(w, textButton(tk("editor.pkOpenAuto", { n: c.auto }), "cap", page.tap(() => launch("auto")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));
    if (c.manual > 0) col.put(centred(w, textButton(tk("editor.pkOpenManual", { n: c.manual }), "cap", page.tap(() => launch("manual")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));
    if (c.missing > 0) col.put(centred(w, textButton(tk("editor.pkOpenMissing", { n: c.missing }), "cap", page.tap(() => launch("missing")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));
  }

  void load();
  return page;
}
