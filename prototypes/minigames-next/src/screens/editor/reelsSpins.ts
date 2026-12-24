// «ПРОКРУТЫ» of the tab «БАРАБАНЫ»: how the spins of the last day, 7 or 30 days came out against the plan (the server says where there
// are too few of them to judge by), and the latest spins, a page at a time. It only shows.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { admin, wording } from "../../services/admin";
import { date, num } from "../../services/i18n";
import { givesOf, newestOver, REELS_REPORT, REELS_SPINS, type ReelSpinRow, type ReelSpins, type ReelsReport } from "../../services/reelsTable";
import { label } from "../../ui/pixi/kit";
import { one, pct } from "./fmt";
import { centred, cut, errorBlock, infoRow, noteBlock, segments, textButton, tk, type Block } from "./kit";
import type { Column, Page } from "./page";

const E = editorLook.px, R = E.reels;
type Days = "1" | "7" | "30";
const PERIODS: { id: Days; text: string }[] = [{ id: "1", text: "editor.moneyDay" }, { id: "7", text: "editor.moneyWeek" }, { id: "30", text: "editor.moneyMonth" }];
const share = (x: number | null): string => (x === null ? "—" : pct(x));
/** how many times a prize should have come: almost never is not «never» */
const planned = (n: number): string => (!n ? "—" : one(n) === one(0) ? tk("editor.reelsUnder") : one(n));
const ticketOf = (s: ReelSpinRow): string => {
  if (s.ticket === "bought") return s.cost ? tk("editor.reelsPaid", { n: s.cost }) : tk("editor.reelsTicketBought");
  return tk(s.ticket === "free" ? "editor.reelsTicketFree" : "editor.reelsTicketWon");
};

export interface SpinsPart {
  /** it is shown: everything is asked for again, what is here stays on the screen meanwhile */
  open(): void;
  draw(col: Column): void;
}
export function spinsPart(page: Page): SpinsPart {
  const got: Partial<Record<Days, ReelsReport>> = {};
  let days: Days = "7", reportErr: string | null = null;
  let list: ReelSpins | null = null, listErr: { text: string; older: boolean } | null = null, asked = 0;

  async function report(): Promise<void> {
    const mine = days;
    reportErr = null;
    page.again();
    try {
      got[mine] = await admin<ReelsReport>("GET", `${REELS_REPORT}?days=${mine}`);
    } catch (e) {
      if (mine === days) reportErr = wording(e);
    }
    if (mine === days) page.render();
  }
  /** the page after the spins that are here (`older`), or the newest ones over them */
  async function read(older: boolean): Promise<void> {
    const mine = ++asked;
    if (listErr) page.again();
    listErr = null;
    try {
      const found = await admin<ReelSpins>("GET", older ? `${REELS_SPINS}?before=${list!.next}` : REELS_SPINS);
      if (mine !== asked) return;
      list = older ? { spins: [...list!.spins, ...found.spins], next: found.next } : newestOver(found, list);
    } catch (e) {
      if (mine !== asked) return;
      listErr = { text: wording(e), older };
    }
    page.render();
  }

  const retry = (col: Column, w: number, err: string, again: () => void): void => {
    col.put(errorBlock(w, err));
    col.put(centred(w, textButton(tk("editor.moneyRetry"), "cap", page.tap(again)), E.row.h));
  };

  function plan(col: Column, r: ReelsReport): void {
    page.group(col, tk("editor.reelsPlan"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.reelsMade"), num(r.spins)));
      c.put(infoRow(rw, tk("editor.reelsMadeBought"), num(r.bought)));
      c.put(infoRow(rw, tk("editor.moneyPlayers"), num(r.players)));
      if (r.back) {
        c.put(infoRow(rw, tk("editor.reelsBackFact"), share(r.back.fact)));
        c.put(infoRow(rw, tk("editor.reelsByPlan"), r.back.stray === null ? share(r.back.plan) : tk("editor.reelsStray", { p: share(r.back.plan), n: pct(r.back.stray) })));
        if (r.back.early) c.put(noteBlock(rw, tk("editor.reelsEarlyBack"), true));
      }
      if (r.hits) {
        c.put(infoRow(rw, tk("editor.reelsHitFact"), pct(r.hits.fact)));
        c.put(infoRow(rw, tk("editor.reelsByPlan"), pct(r.hits.plan)));
        if (r.hits.early) c.put(noteBlock(rw, tk("editor.reelsEarlyHit"), true));
      }
    }, { hint: tk("editor.hintReelsPlan") });
  }
  /** a prize: its name, how many times it came out and how many it should have */
  function drawn(rw: number, name: string, came: string, by: string, role: "row" | "cap"): Block {
    const root = new Container({ label: "drawn" }), h = E.info.h;
    root.addChild(...[label(name, role === "cap" ? "cap" : "text"), label(came, role, { align: "center" }), label(by, role, { align: "center" })]);
    root.children.forEach((l, i) => l.position.set(i ? rw - R.col / 2 - (i === 1 ? R.col + E.gap : 0) : 0, h / 2));
    return { root, h };
  }
  function prizes(col: Column, r: ReelsReport): void {
    const line = (rw: number, p: ReelsReport["prizes"][number]): Block => drawn(rw, givesOf(p), num(p.came), planned(p.plan), "row");
    const sure = r.prizes.filter((p) => !p.early), early = r.prizes.filter((p) => p.early);
    page.group(col, tk("editor.reelsOften"), (c, rw) => {
      c.put(drawn(rw, "", tk("editor.reelsCame"), tk("editor.reelsPlanned"), "cap"));
      for (const p of sure) c.put(line(rw, p));
      if (early.length) c.put(noteBlock(rw, tk("editor.reelsEarlyPrize"), true));
      for (const p of early) c.put(line(rw, p));
    }, { hint: tk("editor.hintReelsOften") });
  }

  /** a spin: who and what they won, then when, by what ticket and the gears caught */
  function spin(rw: number, s: ReelSpinRow): Block {
    const S = R.spin, root = new Container({ label: `spin${s.id}` });
    const won = label(givesOf(s), s.kind === "empty" ? "text" : "hot", { align: "right" });
    const gears = label(s.gears === null ? "" : tk(s.added ? "editor.reelsGearsGave" : "editor.reelsGearsHad", { n: s.gears }), "line", { align: "right" });
    const who = cut(s.player, "row", rw - won.textWidth - E.gap), when = cut(`${date(new Date(s.at * 1000))} · ${ticketOf(s)}`, "line", rw - gears.textWidth - E.gap);
    who.y = won.y = S.topY;
    when.y = gears.y = S.lowY;
    won.x = gears.x = rw;
    root.addChild(who, won, when, gears);
    return { root, h: S.h };
  }
  function latest(col: Column): void {
    page.group(col, tk("editor.reelsLatest"), (c, rw) => {
      if (!list) return void c.put(noteBlock(rw, tk("editor.moneyLoading")));
      if (!list.spins.length) return void c.put(noteBlock(rw, tk("editor.reelsNone")));
      for (const s of list.spins) c.put(spin(rw, s));
    }, { hint: tk("editor.hintReelsLatest") });
    if (list?.next && !listErr) col.put(centred(page.w, textButton(tk("editor.reelsMore"), "cap", page.tap(() => void read(true)), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH }), E.act.addH));
  }

  return {
    open() {
      void report();
      void read(false);
    },
    draw(col) {
      const w = page.w, r = got[days], failed = listErr;
      const again = (): void => void (failed && retry(col, w, failed.text, () => void read(failed.older)));
      col.space(E.gap); // the strip over this one keeps the whole height of a tap
      col.put(segments(w, E.seg.h, PERIODS.map((x) => ({ id: x.id, text: tk(x.text) })), days, (id) => void (!page.host.moved() && id !== days && ((days = id), void report()))));
      if (reportErr) retry(col, w, reportErr, () => void report());
      if (r) {
        plan(col, r);
        if (r.prizes.length) prizes(col, r);
      } else if (!reportErr) col.put(noteBlock(w, tk("editor.moneyLoading")));
      if (!failed?.older) again();
      if (list || !failed) latest(col);
      if (failed?.older) again();
    },
  };
}
