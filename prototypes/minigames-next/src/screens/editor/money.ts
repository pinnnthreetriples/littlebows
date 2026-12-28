// The tab «ДЕНЬГИ»: what the games took and gave in the last day, 7 or 30 days, counted by the server from what really
// happened (GET /api/admin/economy, services/games/economy_report.py). It only shows: nothing here is saved. The period is
// picked on the strip; each period is asked once and kept while the editor is open.
import { admin, ECONOMY_PATH, wording, type EconomyPlays, type EconomyReport } from "../../services/admin";
import { num } from "../../services/i18n";
import { editorLook } from "../../design/parts/editor";
import { one, pct } from "./fmt";
import { errorBlock, infoRow, noteBlock, segments, textButton, tk, type Block } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";
import { Container } from "pixi.js";

const E = editorLook.px;
type Days = "1" | "7" | "30";
const PERIODS: { id: Days; text: string }[] = [{ id: "1", text: "editor.moneyDay" }, { id: "7", text: "editor.moneyWeek" }, { id: "30", text: "editor.moneyMonth" }];
/** a share, or a dash while there was nothing to divide by */
const share = (x: number | null): string => (x === null ? "—" : pct(x));

export function buildMoney(width: number, host: Host): Tab {
  const got: Partial<Record<Days, EconomyReport>> = {};
  let days: Days = "7";
  let err: string | null = null;
  const page = new Page(width, host, draw);

  async function load(): Promise<void> {
    if (got[days]) return page.render();
    const asked = days;
    err = null;
    page.render();
    try {
      got[asked] = await admin<EconomyReport>("GET", `${ECONOMY_PATH}?days=${asked}`);
    } catch (e) {
      if (asked === days) err = wording(e);
    }
    if (asked === days) page.render();
  }

  function centred(w: number, b: Container, h: number): Block {
    const root = new Container({ label: "centred" });
    b.position.set(w / 2, h / 2);
    root.addChild(b);
    return { root, h };
  }

  function plays(col: Column, title: string, hint: string, p: EconomyPlays): void {
    page.group(col, title, (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyPlays"), num(p.plays)));
      c.put(infoRow(rw, tk("editor.moneyPlayers"), num(p.players)));
      c.put(infoRow(rw, tk("editor.moneyHit"), share(p.hit)));
      c.put(infoRow(rw, tk("editor.moneyVideo"), num(p.video)));
      c.put(infoRow(rw, tk("editor.moneyTries"), num(p.tries)));
      c.put(infoRow(rw, tk("editor.moneyDiscount"), num(p.discount)));
      c.put(infoRow(rw, tk("editor.moneyEmpty"), num(p.empty)));
    }, { hint });
  }

  function draw(col: Column): void {
    col.put(segments(page.w, E.seg.h, PERIODS.map((x) => ({ id: x.id, text: tk(x.text) })), days, (id) => void (!host.moved() && id !== days && ((days = id), void load()))));
    const r = got[days];
    if (!r) {
      if (!err) return void col.put(noteBlock(page.w, tk("editor.moneyLoading")));
      col.put(errorBlock(page.w, err));
      return void col.put(centred(page.w, textButton(tk("editor.moneyRetry"), "gold", page.tap(() => void load())), E.row.h));
    }
    const m = r.money;
    page.group(col, tk("editor.moneyStars"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyBought"), num(m.bought)));
      c.put(infoRow(rw, tk("editor.moneyPayers"), tk("editor.moneyPayersOf", { n: m.payers, a: m.new_payers, b: m.repeat_payers })));
      c.put(infoRow(rw, tk("editor.moneyAccount"), tk("editor.moneyAccountOf", { n: num(m.account_tries), s: num(m.account_stars) })));
      c.put(infoRow(rw, tk("editor.moneySpent"), num(m.spent)));
      c.put(infoRow(rw, tk("editor.moneyChests"), num(m.chest_tries)));
      c.put(infoRow(rw, tk("editor.moneyWon"), num(m.won)));
      c.put(infoRow(rw, tk("editor.moneyReturn"), share(m.return)));
    }, { hint: tk("editor.hintMoneyStars") });
    page.group(col, tk("editor.moneyOut"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyTaken"), num(m.taken)));
      c.put(infoRow(rw, tk("editor.moneyCashOut"), share(m.cash_out)));
      c.put(infoRow(rw, tk("editor.moneyWaiting"), num(m.waiting), m.waiting > 0));
      c.put(infoRow(rw, tk("editor.moneyHeld"), num(m.held)));
      c.put(infoRow(rw, tk("editor.moneyHeldOut"), num(m.held_out)));
    }, { hint: tk("editor.hintMoneyOut") });
    plays(col, tk("editor.moneyPaid"), tk("editor.hintMoneyPaid"), r.paid);
    plays(col, tk("editor.moneyFree"), tk("editor.hintMoneyFree"), r.free);
    page.group(col, tk("editor.moneyRoom"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyKeys"), num(r.room.spins)));
      c.put(infoRow(rw, tk("editor.moneyRoomStars"), num(r.room.stars)));
      c.put(infoRow(rw, tk("editor.moneyPerKey"), r.room.average === null ? "—" : one(r.room.average)));
    });
    page.group(col, tk("editor.moneySale"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneySaleGiven"), num(r.sale.given)));
      c.put(infoRow(rw, tk("editor.moneySaleSold"), num(r.sale.sold)));
      c.put(infoRow(rw, tk("editor.moneySaleVideos"), num(r.sale.videos)));
      c.put(infoRow(rw, tk("editor.moneySaleTries"), num(r.sale.tries)));
    });
    page.group(col, tk("editor.moneyDiscounts"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyDiscWon"), num(r.discounts.won)));
      c.put(infoRow(rw, tk("editor.moneyDiscUsed"), num(r.discounts.used)));
    });
    page.group(col, tk("editor.moneyGifts"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.moneyGiftStars"), num(r.gifts.stars)));
      c.put(infoRow(rw, tk("editor.moneyGiftTries"), num(r.gifts.tries)));
      c.put(infoRow(rw, tk("editor.moneyGiftKeys"), num(r.gifts.keys)));
      c.put(infoRow(rw, tk("editor.moneyGiftCoupons"), num(r.gifts.coupons)));
      c.put(infoRow(rw, tk("editor.moneyGiftUsed"), num(r.gifts.used)));
    });
  }

  void load();
  return page;
}
