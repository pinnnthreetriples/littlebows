// «ШАНСЫ» of the tab «БАРАБАНЫ»: what a free and a bought ticket give on average by the draft, then every prize with its chance for each
// of them. A tap on a chance opens the keys; while the owner types, the sheet tells «1 из N», what is left for «Пусто» and what the
// server says of such a table. «Пусто» is never typed: it is the rest of 100 %.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { sheetsLook } from "../../design/parts/sheets";
import { wording } from "../../services/admin";
import { emptyOf, givesOf, lineOf, oneIn, percentOf, SIDES, type ReelRow, type ReelsDraft, type ReelsState, type Side, type SideFigures, type Verdict } from "../../services/reelsTable";
import { plate } from "../../ui/pixi/frames";
import { label } from "../../ui/pixi/kit";
import { askNumber, type Live } from "./ask";
import { dollars, one, pct } from "./fmt";
import { cut, noteBlock, tk, valueBox, type Block } from "./kit";
import type { Column, Page } from "./page";

const E = editorLook.px, R = E.reels;
/** figures after the comma of a percent: a chance is a whole number of thousandths */
const DIGITS = 3;
const HEADS: Record<Side, string> = { free: "editor.reelsFree", bought: "editor.reelsBought" };
const SHEETS: Record<Side, string> = { free: "editor.reelsFreeShort", bought: "editor.reelsBoughtShort" };
const GIVEN: Record<Side, string> = { free: "editor.reelsLiveFree", bought: "editor.reelsLiveBought" };
const NEVER = { big: "editor.reelsNeverBig", cap: "editor.reelsNeverCap" } as const;
/** a share, or a dash: it is being worked out, or won tickets would never end */
const share = (x: number | null | undefined): string => (x === null || x === undefined ? "—" : pct(x));

export interface OddsHost {
  state(): ReelsState;
  draft(): ReelsDraft;
  /** what the server says of the draft; null: it is being asked */
  verdict(): Verdict | null;
  /** this admin may change it */
  main(): boolean;
  judge(d: ReelsDraft): Promise<Verdict>;
  change(d: ReelsDraft): void;
}

/** the middle of a column, from a line's start */
const middle = (rw: number, side: Side): number => rw - R.col / 2 - (side === "free" ? R.col + E.gap : 0);
const withChance = (d: ReelsDraft, id: number, side: Side, n: number): ReelsDraft => ({ ...d, chances: { ...d.chances, [id]: { ...d.chances[id], [side]: n } } });

/** the names of the two columns */
function heads(rw: number): Block {
  const root = new Container({ label: "heads" });
  for (const side of SIDES) {
    const l = label(tk(HEADS[side]), "cap", { align: "center" });
    l.position.set(middle(rw, side), R.headH / 2);
    root.addChild(l);
  }
  return { root, h: R.headH };
}

/** Draws the part into the page's column. */
export function oddsPart(page: Page, o: OddsHost): (col: Column) => void {
  /** a line of the figures: its name, then a number for each ticket; `over`: the red mark under a number past its limit */
  function figure(rw: number, name: string, text: (side: Side) => string, over: (side: Side) => boolean = () => false): Block {
    const root = new Container({ label: "figure" }), l = label(tk(name), "text", { wrap: middle(rw, "free") - R.col / 2 - E.gap }), S = sheetsLook.err;
    const h = Math.max(R.fig, l.height + E.gap);
    l.y = h / 2;
    root.addChild(l);
    for (const side of SIDES) {
      const n = label(text(side), "row", { align: "center" });
      n.position.set(middle(rw, side), h / 2);
      if (over(side)) {
        const mark = plate(R.over.w, R.over.h, { r: S.radius, fill: S.fill, alpha: S.fillAlpha, rim: S.rim, rimAlpha: S.rimAlpha, rimW: S.rimW });
        mark.anchor.set(0.5);
        mark.position.copyFrom(n.position);
        root.addChild(mark);
      }
      root.addChild(n);
    }
    return { root, h };
  }
  function figures(c: Column, rw: number): void {
    const s = o.state(), v = o.verdict(), geared = o.draft().settings.reels_gears_enabled;
    const of = (side: Side): SideFigures | undefined => v?.sides?.[side];
    const over = (side: Side): boolean => !!of(side)?.over;
    c.put(heads(rw));
    c.put(figure(rw, "editor.reelsBack", (side) => share(of(side)?.back), (side) => !geared && over(side)));
    c.put(figure(rw, "editor.reelsStarsBack", (side) => { const x = of(side)?.back; return x === null || x === undefined ? "—" : one(x * s.terms.price); }));
    if (geared) c.put(figure(rw, "editor.reelsMost", (side) => share(of(side)?.most), over));
    c.put(figure(rw, "editor.reelsLimit", (side) => pct(s.verdict.sides?.[side].limit ?? of(side)?.limit ?? 0)));
    c.put(figure(rw, "editor.reelsHit", (side) => share(of(side)?.hit)));
    c.put(noteBlock(rw, tk("editor.reelsTerms", { price: s.terms.price, usd: dollars(s.terms.cents), key: one(s.terms.key_stars) })));
    // over its limit in stars already, the ticket is told of by that
    if (v?.dollars && !over("bought")) c.put(noteBlock(rw, tk("editor.reelsDollars", { usd: dollars(s.terms.cents), p: pct(v.dollars) }), true));
  }

  /** the table still has the prize: it is read again under the open keys, and the prize may have been removed in the bot */
  const has = (id: number): boolean => id in o.draft().chances;
  /** what the keys' sheet tells while a chance is typed: the answer about an earlier value is dropped */
  function live(id: number, side: Side): Live {
    let n = 0;
    return {
      ask(value, say) {
        const mine = ++n, s = o.state();
        if (value === null) return say("", "");
        if (!has(id)) return say("", tk("editor.reelsGone"), true);
        const d = withChance(o.draft(), id, side, Math.round((value * s.units) / 100)), left = emptyOf(d, side, s.units);
        const line = tk(left < 0 ? "editor.reelsLiveOver" : "editor.reelsLive", { odds: oneIn(d.chances[id][side], s.units), left: percentOf(Math.abs(left), s.units) });
        say(line, tk("editor.reelsCounting"));
        setTimeout(() => {
          if (mine !== n) return;
          o.judge(d).then(
            (v) => mine === n && say(line, v.refusal ?? tk(GIVEN[side], { p: share(v.sides?.[side].most), max: pct(v.sides?.[side].limit ?? 0) }), !!v.refusal),
            (e: unknown) => mine === n && say(line, wording(e), true),
          );
        }, R.waitMs);
      },
    };
  }
  async function ask(p: ReelRow, side: Side): Promise<void> {
    const s = o.state(), was = o.draft().chances[p.id][side];
    const n = await askNumber({ title: tk(SHEETS[side]), value: (was * 100) / s.units, min: 0, max: 100, digits: DIGITS, live: live(p.id, side) });
    const units = n === null ? was : Math.round((n * s.units) / 100);
    if (units !== was && has(p.id)) o.change(withChance(o.draft(), p.id, side, units));
  }

  /** a prize: what it gives over its row of pictures, then its two chances */
  function prize(rw: number, p: ReelRow): Block {
    const s = o.state(), d = o.draft(), root = new Container({ label: `prize${p.id}` }), empty = p.kind === "empty";
    const room = middle(rw, "free") - R.col / 2 - E.gap;
    const gives = cut(givesOf(p), "row", room), line = label(empty ? tk("editor.reelsRest") : lineOf(p), "line", { wrap: room });
    gives.y = R.nameY;
    line.y = R.lineY;
    root.addChild(gives, line);
    for (const side of SIDES) {
      const n = empty ? emptyOf(d, side, s.units) : d.chances[p.id][side], text = percentOf(Math.abs(n), s.units);
      const box = empty || !o.main() ? label(text, n < 0 ? "hot" : "row", { align: "center" }) : valueBox(text, page.tap(() => void ask(p, side)), "num", R.rowH);
      box.position.set(middle(rw, side), R.boxY);
      const odds = label(n < 0 ? tk("editor.reelsOver") : oneIn(n, s.units), "line", { align: "center" });
      odds.position.set(middle(rw, side), R.oddsY);
      root.addChild(box, odds);
    }
    return { root, h: R.rowH };
  }
  function prizes(c: Column, rw: number): void {
    const s = o.state(), told = o.verdict()?.never ?? {};
    c.put(heads(rw));
    for (const p of [...s.prizes].sort((a, b) => Number(a.kind === "empty") - Number(b.kind === "empty"))) {
      c.put(prize(rw, p));
      if (told[p.id]) c.put(noteBlock(rw, tk(NEVER[told[p.id]]), true));
    }
    c.put(noteBlock(rw, tk("editor.reelsInBot")));
  }

  return (col) => {
    page.group(col, tk("editor.reelsGives"), figures, { hint: tk("editor.hintReelsGives") });
    page.group(col, tk("editor.reelsChances"), prizes, { hint: tk("editor.hintReelsChances") });
  };
}
