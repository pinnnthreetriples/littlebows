// «ПРОКРУТЫ» of the tab «БАРАБАНЫ»: how the spins of the last day, 7 or 30 days came out against the plan (the server says where there
// are too few of them to judge by), and the latest spins, a page at a time. It only shows.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { admin, wording } from "../../services/admin";
import { date, num } from "../../services/i18n";
import { givesOf, REELS_REPORT, REELS_SPINS, type ReelSpinRow, type ReelSpins, type ReelsReport } from "../../services/reelsTable";
import { label } from "../../ui/pixi/kit";
import { one, pct } from "./fmt";
import { centred, cut, errorBlock, infoRow, noteBlock, segments, textButton, tk, type Block } from "./kit";
import type { Column, Page } from "./page";

const E = editorLook.px, R = E.reels;
type Days = "1" | "7" | "30";
const PERIODS: { id: Days; text: string }[] = [{ id: "1", text: "editor.moneyDay" }, { id: "7", text: "editor.moneyWeek" }, { id: "30", text: "editor.moneyMonth" }];
const share = (x: number | null): string => (x === null ? "—" : pct(x));
const ticketOf = (s: ReelSpinRow): string => {
  if (s.ticket === "bought") return s.cost ? tk("editor.reelsPaid", { n: s.cost }) : tk("editor.reelsTicketBought");
  return tk(s.ticket === "free" ? "editor.reelsTicketFree" : "editor.reelsTicketWon");
};

export interface SpinsPart {
  /** it is shown: what is not here yet is asked for */
  open(): void;
  draw(col: Column): void;
}
export function spinsPart(page: Page): SpinsPart {
  const got: Partial<Record<Days, ReelsReport>> = {};
  let days: Days = "7", reportErr: string | null = null;
  let rows: ReelSpinRow[] | null = null, next: number | null = null, rowsErr: string | null = null, busy = false;

  async function report(): Promise<void> {
    const asked = days;
    reportErr = null;
    if (got[asked]) return page.render();
    page.render();
    try {
      got[asked] = await admin<ReelsReport>("GET", `${REELS_REPORT}?days=${asked}`);
    } catch (e) {
      if (asked === days) reportErr = wording(e);
    }
    if (asked === days) page.render();
  }
  async function more(): Promise<void> {
    if (busy) return;
    busy = true;
    rowsErr = null;
    try {
      const page_ = await admin<ReelSpins>("GET", next === null ? REELS_SPINS : `${REELS_SPINS}?before=${next}`);
      rows = [...(rows ?? []), ...page_.spins];
      next = page_.next;
    } catch (e) {
      rowsErr = wording(e);
    }
    busy = false;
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
    const line = (rw: number, p: ReelsReport["prizes"][number]): Block => drawn(rw, givesOf(p), num(p.came), p.plan ? one(p.plan) : "—", "row");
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
    const list = rows;
    page.group(col, tk("editor.reelsLatest"), (c, rw) => {
      if (!list) return void c.put(noteBlock(rw, tk("editor.moneyLoading")));
      if (!list.length) return void c.put(noteBlock(rw, tk("editor.reelsNone")));
      for (const s of list) c.put(spin(rw, s));
    }, { hint: tk("editor.hintReelsLatest") });
    if (next !== null && !rowsErr) col.put(centred(page.w, textButton(tk("editor.reelsMore"), "cap", page.tap(() => void more()), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH }), E.act.addH));
  }

  return {
    open() {
      if (!got[days]) void report();
      if (!rows) void more();
    },
    draw(col) {
      const w = page.w, r = got[days];
      col.put(segments(w, E.seg.kindH, PERIODS.map((x) => ({ id: x.id, text: tk(x.text) })), days, (id) => void (!page.host.moved() && id !== days && ((days = id), void report())), E.seg.kindH));
      if (r) {
        plan(col, r);
        if (r.prizes.length) prizes(col, r);
      } else if (reportErr) retry(col, w, reportErr, () => void report());
      else col.put(noteBlock(w, tk("editor.moneyLoading")));
      if (rowsErr && !rows) return retry(col, w, rowsErr, () => void more());
      latest(col);
      if (rowsErr) retry(col, w, rowsErr, () => void more());
    },
  };
}
