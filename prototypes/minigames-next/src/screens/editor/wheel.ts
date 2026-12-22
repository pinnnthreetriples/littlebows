// The tab «КОЛЕСО»: the ordinary wheel's one shared prize pool. On top three numbers say what a try gives and what the archive
// holds; below, every prize is one short line (its picture, what it gives, its chance). A tap opens the line: what drops, how
// much, its weight for an ordinary and for a bought try (each with the chance it makes), its name, up/down and remove. Every
// setting has a «?» that opens a short hint under it. A change is sent at once; while it is saved the tab takes no taps, and a
// refusal of the server stands under the prize. Prizes with the same kind and amount share one sector of the players' wheel.
// The tab is drawn again from the server's answer after every change (its pieces are cached, so this is cheap).
import { Container } from "pixi.js";
import type { ArtName } from "../../design/art";
import { editorLook } from "../../design/parts/editor";
import {
  admin, amountOf, kindOf, NEW_PRIZE, PAID_WEIGHT, patchFor, PAYOUT_PATH, PRIZE_KINDS, PRIZE_TITLE_MAX, PRIZES_PATH, WEIGHT, wording,
  type Pool, type Prize, type PrizeKind,
} from "../../services/admin";
import { notice } from "../../ui/notice";
import { plate } from "../../ui/pixi/frames";
import { label, pic, pressable } from "../../ui/pixi/kit";
import { Sticker } from "../../ui/pixi/sticker";
import { askNumber, askSure, askText } from "./ask";
import { pct, two } from "./fmt";
import { cut, errorBlock, glyph, helpMark, hintBlock, infoRow, lines, noteBlock, reveal, roundButton, segments, settingRow, textButton, titleBlock, tk, valueBox, type Block } from "./kit";
import { column, Page, type Column, type Host, type Tab } from "./page";
import { payoutGroup } from "./payout";

const E = editorLook.px;
const KINDS: PrizeKind[] = ["videos", "tries", "discount", "coupon", "empty"];
const LABEL: Record<PrizeKind, string> = { videos: "editor.kindVideos", tries: "editor.kindTries", discount: "editor.kindDiscount", coupon: "editor.kindCoupon", empty: "editor.kindEmpty" };
const NOUN: Record<PrizeKind, string> = { videos: "editor.nounVideos", tries: "editor.nounTries", discount: "editor.nounDiscount", coupon: "editor.nounCoupon", empty: "" };
/** what a prize gives, as its line says it: «1 видео», «3 попытки», «Скидка 20 %», «Пусто» */
const GIVES: Record<PrizeKind, string> = { videos: "editor.amtVideos", tries: "editor.amtTries", discount: "editor.amtDiscount", coupon: "editor.amtCoupon", empty: "editor.kindEmpty" };
/** the hint under each setting of a prize, and under the three numbers */
const HINT = {
  Sums: "editor.hintSums", Kind: "editor.hintKind", Amount: "editor.hintAmount", Weight: "editor.hintWeight", Paid: "editor.hintPaid", Name: "editor.hintName",
} as const;
/** the id the server's refusal of a payout stands under (no prize has it) */
const PAYOUT = -1;
const ICON: Record<PrizeKind, ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", coupon: "ic_discount", empty: "ic_empty" };

/** Builds the tab from the server's pool ({ prizes, sectors_max, min_sectors, averages, stock }), `width` wide. */
export function buildWheel(first: Pool, width: number, host: Host): Tab {
  let pool = first;
  /** the open prize */
  let opened: number | null = null;
  /** the server's refusal: under a prize, or (null) under «+ ПРИЗ» */
  let err: { id: number | null; text: string } | null = null;
  const places = new Map<number, { y: number; h: number }>();
  const page = new Page(width, host, draw);
  const { tap, again, render } = page, help = (id: string): { on: boolean; tap: () => void } => page.help(id);

  /** one change: the tab waits for the answer, then shows the server's pool, or its refusal under the prize */
  async function send(id: number | null, call: () => Promise<{ pool: Pool }>): Promise<boolean> {
    page.busy(true);
    err = null;
    try {
      pool = (await call()).pool;
      notice("done", tk("editor.saved"));
      return true;
    } catch (e) {
      err = { id, text: wording(e) };
      if (id !== null && id !== PAYOUT) opened = id;
      return false;
    } finally {
      page.busy(false);
      render();
    }
  }
  const commit = (id: number, patch: Record<string, number | string | boolean>): Promise<boolean> => send(id, () => admin<{ pool: Pool }>("PATCH", `${PRIZES_PATH}/${id}`, patch));
  const look = (id: number | null): void => {
    const at = id === null ? null : places.get(id);
    if (at) host.show(at.y, at.h);
  };
  // the server keeps every prize in its place and swaps what two neighbours hold: the open line follows the prize to its new place
  async function move(p: Prize, direction: "up" | "down"): Promise<void> {
    const from = pool.prizes.findIndex((x) => x.id === p.id);
    if (!(await send(p.id, () => admin<{ pool: Pool }>("POST", `${PRIZES_PATH}/${p.id}/move`, { direction })))) return;
    opened = pool.prizes[from + (direction === "up" ? -1 : 1)]?.id ?? opened;
    render();
    look(opened);
  }
  async function remove(p: Prize): Promise<void> {
    if (!(await askSure({ title: tk("editor.askPrizeTitle"), text: tk("editor.askPrizeText"), no: tk("editor.cancel"), yes: tk("editor.remove") }))) return;
    if (await send(p.id, () => admin<{ pool: Pool }>("DELETE", `${PRIZES_PATH}/${p.id}`))) opened = null;
  }
  async function add(): Promise<void> {
    const had = new Set(pool.prizes.map((p) => p.id));
    if (!(await send(null, () => admin<{ pool: Pool }>("POST", PRIZES_PATH, NEW_PRIZE)))) return;
    opened = pool.prizes.find((p) => !had.has(p.id))?.id ?? null;
    page.fresh = `body:${opened}`;
    render();
    look(opened);
  }
  async function number(p: Prize, title: string, value: number, range: { min: number; max: number }, patch: (n: number) => Record<string, number | boolean>): Promise<void> {
    const n = await askNumber({ title, value, ...range });
    if (n !== null && n !== value) void commit(p.id, patch(n));
  }

  /** the wheel's numbers: three in thirds (what a free and a bought try give on average, the archive), then rows «what: how much»
   *  and, in full lines, what is wrong */
  function sums(): Block {
    const S = E.sums, w = page.w, hint = page.hint, box = new Container({ label: "sums" }), X = lines(w - 2 * E.pad);
    const name = label(tk("editor.sumTitle"), "cap");
    name.position.set(E.pad, E.pad + S.headH / 2);
    const q = helpMark(hint === "sums", help("sums").tap);
    q.position.set(E.pad + X.help, E.pad + S.headH / 2);
    box.addChild(name, q);
    let y = E.pad + S.headH + E.gap;
    const tiles = [[two(pool.average), "editor.tileFree"], [two(pool.paid_average), "editor.tilePaid"], [String(pool.stock), "editor.tileStock"]];
    const tw = (w - 2 * E.pad) / tiles.length;
    tiles.forEach(([value, caption], i) => {
      const x = E.pad + tw * (i + 0.5);
      const n = new Sticker({ text: value, role: "numS" });
      n.position.set(x, y + S.numH / 2);
      const cap = label(tk(caption), "line", { align: "center" });
      cap.position.set(x, y + S.numH + S.capGap + S.capH / 2);
      box.addChild(n, cap);
    });
    y += S.numH + S.capGap + S.capH + E.pad;
    const put = (b: Block): void => {
      b.root.position.set(E.pad, y);
      y += b.h;
      box.addChild(b.root);
    };
    const row = (what: string, much: string, warn = false): void => put(infoRow(w - 2 * E.pad, what, much, warn));
    const warn = (text: string): void => put(noteBlock(w - 2 * E.pad, text, true));
    if (!pool.endless && pool.tries_per_play > 0 && pool.per_free_try !== null) row(tk("editor.sumChain"), two(pool.per_free_try));
    const sectors = new Set(pool.prizes.map((x) => `${x.videos}/${x.tries}/${x.discount}/${x.discount > 0 && x.coupon}`)).size;
    row(tk("editor.sumSectors"), tk("editor.sumOf", { n: sectors, max: pool.sectors_max }), sectors > pool.sectors_max);
    if (pool.endless) warn(tk("editor.endless"));
    if (!pool.playable) warn(tk("editor.notPlayable"));
    box.addChildAt(plate(w, y + E.pad, E.card), 0);
    return { root: box, h: y + E.pad };
  }

  /** what opens under a prize's line: what drops, how much, the two weights with the chances they make, the name, the actions */
  function body(p: Prize, i: number, share: number, bought: number): Block {
    const A = E.act, w = page.w, hint = page.hint, fresh = page.fresh, k = kindOf(p), box = new Container({ label: "body" });
    const rw = w - 2 * E.pad, X = lines(rw), id = (name: string): string => `${p.id}:${name}`;
    const col = column(box, E.pad, 0, E.pad);
    const row = (name: keyof typeof HINT, b: Block): void => {
      col.put(b);
      if (hint === id(name)) col.put(hintBlock(rw, tk(HINT[name])), fresh === `hint:${id(name)}`);
    };

    const kinds = new Container({ label: "kinds" });
    const seg = segments(X.boxEnd, E.seg.kindH, KINDS.map((x) => ({ id: x, text: tk(LABEL[x]) })), k, (x) => tap(() => void commit(p.id, patchFor(x, PRIZE_KINDS[x].def)))(), E.row.h);
    seg.root.y = (E.row.h - seg.h) / 2;
    const q = helpMark(hint === id("Kind"), help(id("Kind")).tap, E.row.h);
    q.position.set(X.help, E.row.h / 2);
    kinds.addChild(seg.root, q);
    row("Kind", { root: kinds, h: E.row.h });

    if (k !== "empty")
      row("Amount", settingRow(rw, {
        title: tk(NOUN[k]), help: help(id("Amount")),
        control: valueBox(String(amountOf(p, k)), tap(() => void number(p, tk(NOUN[k]), amountOf(p, k), { min: 1, max: PRIZE_KINDS[k].max }, (n) => patchFor(k, n)))),
      }));
    row("Weight", settingRow(rw, {
      title: tk("editor.weightFree"), help: help(id("Weight")), note: pct(share),
      control: valueBox(String(p.weight), tap(() => void number(p, tk("editor.weightFree"), p.weight, WEIGHT, (n) => ({ weight: n })))),
    }));
    row("Paid", settingRow(rw, {
      title: tk("editor.weightPaid"), help: help(id("Paid")), note: bought ? pct(bought) : tk("editor.oddsNever"),
      control: valueBox(String(p.paid_weight), tap(() => void number(p, tk("editor.weightPaid"), p.paid_weight, PAID_WEIGHT, (n) => ({ paid_weight: n })))),
    }));
    const name = valueBox(p.title || tk("editor.noName"), tap(() => {
      const b = name.getBounds();
      void askText({ x: b.x, y: b.y, width: b.width, height: b.height }, p.title ?? "", PRIZE_TITLE_MAX).then((v) => v !== null && void commit(p.id, { title: v }));
    }), "plain");
    row("Name", settingRow(rw, { title: tk("editor.prizeName"), help: help(id("Name")), control: name }));

    // the actions: up and down at the start of the line, «УБРАТЬ» at its end
    const acts = new Container({ label: "actions" });
    const up = roundButton("up", tap(() => void move(p, "up")), i === 0, A.size, { rowH: A.h, x: [Infinity, E.gap / 2] });
    const down = roundButton("down", tap(() => void move(p, "down")), i === pool.prizes.length - 1, A.size, { rowH: A.h, x: [E.gap / 2, Infinity] });
    up.position.set(A.size / 2, A.h / 2);
    down.position.set(A.size + E.gap + A.size / 2, A.h / 2);
    const rm = textButton(tk("editor.remove"), "cap", tap(() => void remove(p)));
    rm.position.set(rw - rm.w / 2, A.h / 2);
    acts.addChild(up, down, rm);
    col.put({ root: acts, h: A.h });
    if (err?.id === p.id) {
      col.space(E.gap);
      col.put(errorBlock(rw, err.text));
    }

    const bh = col.h + E.pad;
    box.addChildAt(plate(w, bh, E.body.plate), 0);
    return { root: box, h: bh };
  }

  /** a prize: its line, and under it (when open) its settings */
  function prize(p: Prize, i: number, share: number, bought: number): Block {
    const P = E.prize, w = page.w, k = kindOf(p), on = opened === p.id, box = new Container({ label: `prize${p.id}` });
    const X = lines(w - 2 * E.pad), head = new Container({ label: "head" });
    const icon = pic(ICON[k], P.icon);
    icon.position.set(E.pad + P.icon / 2, P.h / 2);
    // the arrow stands in the «?» column, the chance ends where the values' boxes end
    const mark = glyph(on ? "shut" : "open");
    mark.position.set(E.pad + X.help, P.h / 2);
    const chance = label(pct(share), "hot", { align: "right" });
    chance.position.set(E.pad + X.boxEnd, P.h / 2);
    const tx = E.pad + P.icon + E.pad, room = E.pad + X.boxEnd - P.pctW - E.gap - tx;
    const sub = p.active ? (p.title ?? "") : tk("editor.inactive");
    const gives = cut(tk(GIVES[k], { n: amountOf(p, k) }), "row", room);
    gives.position.set(tx, P.h / 2 - (sub ? P.pairUp : 0));
    head.addChild(plate(w, P.h, on ? E.cardOn : E.card), icon, gives, chance, mark);
    if (sub) {
      const under = cut(sub, p.active ? "line" : "hot", room);
      under.position.set(tx, P.h / 2 + P.pairDown);
      head.addChild(under);
    }
    if (!p.active) icon.alpha = gives.alpha = chance.alpha = P.offAlpha;
    head.pivot.set(w / 2, P.h / 2);
    head.position.set(w / 2, P.h / 2);
    pressable(head, tap(() => {
      opened = on ? null : p.id;
      page.fresh = on ? null : `body:${p.id}`;
      page.hint = null;
      again();
    }), { scale: P.press, hit: { x: 0, y: 0, w, h: P.h } });
    box.addChild(head);
    if (!on) return { root: box, h: P.h };
    const b = body(p, i, share, bought);
    b.root.y = P.h + E.body.top;
    box.addChild(b.root);
    if (page.fresh === `body:${p.id}`) reveal(b.root);
    return { root: box, h: P.h + E.body.top + b.h };
  }

  function draw(col: Column): void {
    const w = page.w;
    places.clear();
    col.put(sums());
    page.hintOf(col, "sums", tk(HINT.Sums), w);
    col.space(E.group - E.gap);
    payoutGroup(page, col, pool, err?.id === PAYOUT ? err.text : null, (body) => void send(PAYOUT, () => admin<{ pool: Pool }>("PUT", PAYOUT_PATH, body)));
    col.put(titleBlock(w, tk("editor.prizesTitle")));
    // a prize the archive cannot pay out has no chance; a bought try never draws a prize the players see at 0 % (the server's rule)
    const free = (p: Prize): number => (p.active ? p.weight : 0), paid = (p: Prize): number => (free(p) > 0 ? p.paid_weight : 0);
    const freeSum = pool.prizes.reduce((a, p) => a + free(p), 0), paidSum = pool.prizes.reduce((a, p) => a + paid(p), 0);
    pool.prizes.forEach((p, i) => {
      const y = col.y, b = col.put(prize(p, i, freeSum ? free(p) / freeSum : 0, paidSum ? paid(p) / paidSum : 0));
      places.set(p.id, { y, h: b.h });
    });
    col.space(E.group - E.gap);
    const more = new Container({ label: "add" });
    const plus = textButton(tk("editor.addPrize"), "gold", tap(() => void add()), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH });
    plus.position.set(w / 2, E.act.addH / 2);
    more.addChild(plus);
    col.put({ root: more, h: E.act.addH });
    if (err && err.id === null) col.put(errorBlock(w, err.text));
  }

  render();
  return page;
}
