// The tab «КОМНАТА»: the star wheel of the secret room. The owner edits the sectors (a table: stars, weight, the chance it makes),
// the price of a spin, the star packs and the stars withdrawal (window in days, least balance), sees the average win of a key, and
// saves everything at once with «СОХРАНИТЬ» (PUT /api/admin/room). Until then the changes live in the tab only. The price, the
// packs, the withdrawal and the gifts are the main admin's: another one reads them. A save carries the prices only when they were changed here.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { admin, GIFT_VIDEOS_MAX, NEW_SECTOR, ROOM_PATH, setsPrices, wording, type RoomState } from "../../services/admin";
import { topupClosed } from "../../services/game";
import { notice } from "../../ui/notice";
import { label } from "../../ui/pixi/kit";
import { askNumber, askSure } from "./ask";
import { one, pct } from "./fmt";
import { centred, errorBlock, infoRow, lines, noteBlock, roundButton, signButton, textButton, tk, valueBox } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";

const E = editorLook.px;
/** the packs another admin reads: so many on a line (four of any size have room on a narrow screen) */
const PACKS_A_LINE = 4;

interface Draft {
  sectors: { stars: number; weight: number }[];
  spin_price: number;
  packs: number[];
  withdraw_days: number;
  withdraw_min: number;
  top_deposit: number;
  free_cap: number;
  gift_super_stars: number;
  gift_super_videos: number;
  gift_full_stars: number;
  gift_full_tariff: number;
}
const draftOf = (r: RoomState): Draft => ({
  sectors: r.sectors.map((s) => ({ stars: s.stars, weight: s.weight })), spin_price: r.spin_price, packs: [...r.packs], withdraw_days: r.withdraw_days, withdraw_min: r.withdraw_min,
  top_deposit: r.top_deposit, free_cap: r.free_cap,
  gift_super_stars: r.gift_super_stars, gift_super_videos: r.gift_super_videos, gift_full_stars: r.gift_full_stars, gift_full_tariff: r.gift_full_tariff,
});

/** Builds the tab from the server's answer ({ sectors, spin_price, packs, withdraw_days, withdraw_min, limits }). */
export function buildRoom(state: RoomState, width: number, host: Host): Tab {
  const L = state.limits, main = setsPrices(state);
  let saved = JSON.stringify(draftOf(state));
  let d = draftOf(state);
  let err: string | null = null;
  /** why a pack was not added */
  let packErr: string | null = null;
  const dirty = (): boolean => JSON.stringify(d) !== saved;
  const page = new Page(width, host, draw, dirty);
  const { tap, again, render } = page;
  const total = (): number => d.sectors.reduce((a, s) => a + s.weight, 0);

  async function ask(title: string, value: number, min: number, max: number, set: (n: number) => void): Promise<void> {
    const n = await askNumber({ title, value, min, max });
    if (n === null || n === value) return;
    set(n);
    render();
  }
  async function removeSector(i: number): Promise<void> {
    const have = d.sectors[i].stars; // an empty sector goes without asking
    if (have && !(await askSure({ title: tk("editor.askSectorTitle"), text: tk("editor.askSectorText", { n: have }), no: tk("editor.cancel"), yes: tk("editor.remove") }))) return;
    d.sectors.splice(i, 1);
    render();
  }
  async function addPack(): Promise<void> {
    const n = await askNumber({ title: tk("editor.packNew"), value: L.pack_max > 100 ? 100 : 1, min: 1, max: L.pack_max });
    if (n === null) return;
    packErr = d.packs.includes(n) ? tk("editor.packDup") : null;
    if (!packErr) d.packs = [...d.packs, n].sort((a, b) => a - b);
    render();
  }
  async function save(): Promise<void> {
    page.busy(true);
    err = null;
    try {
      // prices go only when they were changed here (JSON drops what is undefined): since the tab was opened they may have changed in the bot
      const was = JSON.parse(saved) as Draft;
      const theirs = main ? {} : { withdraw_days: undefined, withdraw_min: undefined, gift_super_stars: undefined, gift_super_videos: undefined, gift_full_stars: undefined, gift_full_tariff: undefined };
      const body = { ...d, ...theirs, spin_price: d.spin_price === was.spin_price ? undefined : d.spin_price, packs: d.packs.join() === was.packs.join() ? undefined : d.packs };
      // the server's answer is the saved state (it may have normalised something)
      d = draftOf(await admin<RoomState>("PUT", ROOM_PATH, body));
      saved = JSON.stringify(d);
      notice("done", tk("editor.saved"));
    } catch (e) {
      err = wording(e);
    } finally {
      page.busy(false);
      render();
    }
  }

  /** the table of sectors: the columns' names, then a line per sector */
  function sectors(c: Column, rw: number): void {
    const S = E.sector, V = E.value, X = lines(rw), sum = total();
    const starsX = S.x + V.w / 2, weightX = S.x + V.w + E.gap + V.w / 2;
    const head = new Container({ label: "sectorsHead" });
    [[tk("editor.stars"), starsX, "center"], [tk("editor.weight"), weightX, "center"], [tk("editor.chance"), X.boxEnd, "right"]].forEach(([text, x, align]) => {
      const l = label(text as string, "cap", { align: align as "center" | "right" });
      l.position.set(x as number, S.headH / 2);
      head.addChild(l);
    });
    c.put({ root: head, h: S.headH });
    d.sectors.forEach((s, i) => {
      const row = new Container({ label: `sector${i}` }), y = E.row.h / 2;
      const n = label(String(i + 1), "line");
      n.y = y;
      const stars = valueBox(String(s.stars), tap(() => void ask(tk("editor.stars"), s.stars, 0, L.stars_max, (v) => (s.stars = v))));
      stars.position.set(starsX, y);
      const weight = valueBox(String(s.weight), tap(() => void ask(tk("editor.weight"), s.weight, 0, L.weight_max, (v) => (s.weight = v))));
      weight.position.set(weightX, y);
      const chance = label(pct(sum ? s.weight / sum : 0), "hot", { align: "right" });
      chance.position.set(X.boxEnd, y);
      const rm = signButton("cross", tap(() => void removeSector(i)), d.sectors.length <= L.sectors_min);
      rm.position.set(X.help, y);
      row.addChild(n, stars, weight, chance, rm);
      c.put({ root: row, h: E.row.h });
    });
    c.put(infoRow(rw, tk("editor.sumSectors"), tk("editor.sumOf", { n: d.sectors.length, max: L.sectors_max })));
  }

  /** the packs: a box each (a tap takes it away, the last one stays), then «+» */
  function packs(c: Column, rw: number): void {
    const V = E.value, per = Math.floor((rw + E.gap) / (V.w + E.gap)), box = new Container({ label: "packs" });
    const full = d.packs.length >= L.packs_max;
    const items: Container[] = d.packs.map((n) => valueBox(String(n), tap(() => {
      if (d.packs.length <= 1) return;
      d.packs = d.packs.filter((v) => v !== n);
      packErr = null;
      again();
    })));
    const plus = roundButton("plus", tap(() => void addPack()), full, V.w);
    items.push(plus);
    items.forEach((it, i) => it.position.set((i % per) * (V.w + E.gap) + V.w / 2, Math.floor(i / per) * (V.h + E.gap) + V.h / 2));
    box.addChild(...items);
    const rowsN = Math.ceil(items.length / per);
    c.put({ root: box, h: rowsN * V.h + (rowsN - 1) * E.gap });
    if (packErr) c.put(infoRow(rw, packErr, "", true));
  }

  /** the packs for an admin who does not change them */
  function packsRead(c: Column, rw: number): void {
    for (let i = 0; i < d.packs.length; i += PACKS_A_LINE) c.put(infoRow(rw, i ? "" : tk("editor.packsNow"), d.packs.slice(i, i + PACKS_A_LINE).join(" · ")));
    c.put(noteBlock(rw, tk("editor.pricesMain")));
  }

  function draw(col: Column): void {
    const w = page.w, sum = total();
    page.group(col, tk("editor.roomSectors"), sectors, { hint: tk("editor.hintSectors") });
    col.space(E.gap - E.group);
    col.put(centred(w, textButton(tk("editor.addSector"), "cap", tap(() => {
      d.sectors.push({ ...NEW_SECTOR });
      again();
    }), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH, off: d.sectors.length >= L.sectors_max }), E.act.addH));
    col.space(E.group - E.gap);

    page.group(col, tk("editor.roomSpin"), (c, rw) => {
      if (main) page.number(c, rw, { id: "price", title: tk("editor.price"), sheet: tk("editor.priceShort"), hint: tk("editor.hintPrice"), value: d.spin_price, min: 1, max: L.price_max, set: (n) => ((d.spin_price = n), render()) });
      else {
        c.put(infoRow(rw, tk("editor.price"), String(d.spin_price)));
        c.put(noteBlock(rw, tk("editor.pricesMain")));
      }
      c.put(infoRow(rw, tk("editor.avg"), tk("editor.avgOf", { n: one(d.sectors.reduce((a, s) => a + (sum ? (s.stars * s.weight) / sum : 0), 0)) })));
    });
    page.group(col, tk("editor.roomTop"), (c, rw) => {
      page.number(c, rw, { id: "topDeposit", title: tk("editor.topDeposit"), sheet: tk("editor.topDepositShort"), hint: tk("editor.hintTopDeposit"), value: d.top_deposit, min: 0, max: L.stars_max, mid: true, set: (n) => ((d.top_deposit = n), render()) });
      page.number(c, rw, { id: "freeCap", title: tk("editor.freeCap"), sheet: tk("editor.freeCapShort"), hint: tk("editor.hintFreeCap"), value: d.free_cap, min: 0, max: L.stars_max, mid: true, set: (n) => ((d.free_cap = n), render()) });
    });
    // the packs only while stars are sold (owner 2026-12-25); the hint tells how to change them
    if (!topupClosed()) page.group(col, tk("editor.roomPacks"), main ? packs : packsRead, { hint: main ? tk("editor.hintPacks") : undefined });
    page.group(col, tk("editor.roomWithdraw"), (c, rw) => {
      if (!main) {
        c.put(infoRow(rw, tk("editor.withdrawDays"), String(d.withdraw_days)));
        c.put(infoRow(rw, tk("editor.withdrawMin"), String(d.withdraw_min)));
        return void c.put(noteBlock(rw, tk("editor.termsMain")));
      }
      page.number(c, rw, { id: "days", title: tk("editor.withdrawDays"), sheet: tk("editor.withdrawDaysShort"), hint: tk("editor.hintDays"), value: d.withdraw_days, min: 1, max: L.withdraw_days_max, set: (n) => ((d.withdraw_days = n), render()) });
      page.number(c, rw, { id: "least", title: tk("editor.withdrawMin"), sheet: tk("editor.withdrawMinShort"), hint: tk("editor.hintLeast"), value: d.withdraw_min, min: 1, max: L.withdraw_min_max, mid: true, set: (n) => ((d.withdraw_min = n), render()) });
    });

    page.group(col, tk("editor.gifts"), (c, rw) => {
      const all = [{ id: 0, name: tk("editor.giftNoTariff") }, ...state.gift_tariffs], at = Math.max(0, all.findIndex((x) => x.id === d.gift_full_tariff));
      if (!main) {
        const rows: [string, string][] = [["editor.giftSuper", String(d.gift_super_stars)], ["editor.giftVideos", String(d.gift_super_videos)], ["editor.giftFull", String(d.gift_full_stars)], ["editor.giftTariff", ""]];
        for (const [name, value] of rows) c.put(infoRow(rw, tk(name), value));
        c.put(noteBlock(rw, all[at].name)); // on a line of its own: it may be long
        return void c.put(noteBlock(rw, tk("editor.termsMain")));
      }
      const goal = (id: "gift_super_stars" | "gift_full_stars", title: string): void =>
        page.number(c, rw, { id, title, sheet: tk("editor.giftGoalShort"), hint: tk("editor.hintGiftGoal"), value: d[id], min: 0, max: L.stars_max, mid: true, set: (n) => ((d[id] = n), render()) });
      goal("gift_super_stars", tk("editor.giftSuper"));
      page.number(c, rw, { id: "giftVideos", title: tk("editor.giftVideos"), sheet: tk("editor.giftVideosShort"), hint: tk("editor.hintGiftVideos"), value: d.gift_super_videos, min: 1, max: GIFT_VIDEOS_MAX, set: (n) => ((d.gift_super_videos = n), render()) });
      goal("gift_full_stars", tk("editor.giftFull"));
      // a tap goes on to the next tariff with a link, then to «none»
      c.put(infoRow(rw, tk("editor.giftTariff"), ""));
      c.put(centred(rw, textButton(all[at].name, "cap", tap(() => {
        d.gift_full_tariff = all[(at + 1) % all.length].id;
        render();
      }), { h: E.act.addH, w: rw, rowH: E.act.addH, off: all.length < 2 }), E.act.addH));
    }, { hint: main ? tk("editor.hintGifts") : undefined });

    // saving: everything at once; nothing to save, or weights that sum to nothing: the button is pale
    if (!sum) col.put(errorBlock(w, tk("editor.noWeight")));
    if (err) col.put(errorBlock(w, err));
    col.put(centred(w, textButton(tk("editor.save"), "gold", tap(() => void save()), { h: E.act.addH, w, rowH: E.act.addH, off: !dirty() || !sum }), E.act.addH));
  }

  render();
  return page;
}
