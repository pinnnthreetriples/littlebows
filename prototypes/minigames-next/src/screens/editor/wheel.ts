// The tab «КОЛЕСО»: the ordinary wheel's one shared prize pool. At the top three tiles say what a try gives and what the archive holds;
// below, every prize is one short line (its picture, what it gives, its chance). A tap opens the line: what drops, how much, its weight
// for an ordinary and for a bought try (each with the chance it makes), its name, up/down and remove. Every field saves itself when it is
// settled (a rollback and a red line when the server refuses); the saves of one prize go one after another. Prizes with the same kind
// and amount share one sector of the players' wheel.
import gsap from "gsap";
import { editorLook } from "../../design/parts/editor";
import { ease, time } from "../../design/tokens";
import {
  admin, kindOf, NEW_PRIZE, PAID_WEIGHT, patchFor, PRIZE_KINDS, PRIZE_TITLE_MAX, PRIZES_PATH, WEIGHT, wording,
  type Pool, type Prize, type PrizeKind,
} from "../../services/admin";
import { has, tex } from "../../core/assets";
import type { ArtName } from "../../design/art";
import { button } from "../../ui/dom/sheet";
import { toast } from "../../ui/dom/toast";
import { el, tk } from "../../ui/dom/parts";
import { textField, type TextField } from "./block";
import { ask } from "./confirm";
import { iconBtn, meter, numberField, segmented, type NumberField, type Segmented } from "./fields";
import { pct, richText, two } from "./fmt";

const M = editorLook.motion;
const KINDS: PrizeKind[] = ["videos", "tries", "discount", "empty"];
const LABEL: Record<PrizeKind, string> = { videos: "editor.kindVideos", tries: "editor.kindTries", discount: "editor.kindDiscount", empty: "editor.kindEmpty" };
const NOUN: Record<PrizeKind, string> = { videos: "editor.nounVideos", tries: "editor.nounTries", discount: "editor.nounDiscount", empty: "" };
/** what a prize gives, as its line says it: «1 видео», «3 попытки», «Скидка 20 %», «Пусто» */
const GIVES: Record<PrizeKind, string> = { videos: "editor.amtVideos", tries: "editor.amtTries", discount: "editor.amtDiscount", empty: "editor.kindEmpty" };
const ICON: Record<PrizeKind, ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", empty: "ic_empty" };
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

/** Draws an art picture (an atlas frame) into a canvas for the DOM; an empty canvas when its bundle is not loaded. */
function artPic(name: ArtName, into: HTMLCanvasElement): void {
  const ctx = into.getContext("2d");
  if (!ctx || !has(name)) return;
  const t = tex(name);
  const res = t.source.resolution;
  const f = t.frame;
  const src = t.source.resource as CanvasImageSource;
  into.width = Math.round(f.width * res);
  into.height = Math.round(f.height * res);
  ctx.clearRect(0, 0, into.width, into.height);
  ctx.drawImage(src, f.x * res, f.y * res, f.width * res, f.height * res, 0, 0, into.width, into.height);
}
const picture = (name: ArtName, cls: string): HTMLElement => {
  const box = el("span", cls);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  artPic(name, canvas);
  box.append(canvas);
  return box;
};

interface Row {
  el: HTMLElement;
  p: Prize;
  kind: PrizeKind | "";
  head: HTMLButtonElement;
  pic: HTMLCanvasElement;
  gives: HTMLElement;
  /** the prize's name, or «does not drop: too few videos in the archive» */
  sub: HTMLElement;
  pct: HTMLElement;
  m: ReturnType<typeof meter>;
  body: HTMLElement;
  seg: Segmented<PrizeKind>;
  amountBox: HTMLElement;
  amount: NumberField | null;
  weight: NumberField;
  paid: NumberField;
  title: TextField;
  foot: HTMLElement;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
  rm: HTMLButtonElement;
  /** the saves of this prize go one after another; `waiting` counts the ones not finished yet */
  queue: Promise<void>;
  waiting: number;
}

/** Builds the tab from the server's pool ({ prizes, sectors_max, min_sectors, averages, stock }). */
export function buildWheel(first: Pool): { el: HTMLElement } {
  const root = el("section", "ed-sec ed-wheel");
  const sums = el("section", "dm-card ed-sums");
  const list = el("div", "ed-list");
  const addBox = el("div", "ed-add");
  const note = el("p", "dm-err");
  note.setAttribute("role", "alert");
  note.hidden = true;
  root.append(el("h2", "dm-h ed-hd", tk("editor.prizesTitle")), sums, list, addBox, note);
  const rows = new Map<number, Row>();
  const gone = ask({ title: tk("editor.askPrizeTitle"), no: tk("editor.cancel"), yes: tk("editor.remove") });
  let pool = first;
  let opened: Row | null = null;

  /** opens one prize's line (and closes the one that was open); `null` closes them all */
  function openRow(r: Row | null): void {
    for (const x of rows.values()) {
      const on = x === r;
      x.body.hidden = !on;
      x.head.setAttribute("aria-expanded", String(on));
      x.el.classList.toggle("on", on);
    }
    opened = r;
  }

  function makeRow(p: Prize): Row {
    const row = el("article", "dm-card ed-prize");
    const head = el("button", "ed-ph");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    const pic = picture(ICON[kindOf(p)], "ed-pic");
    const words = el("span", "ed-pw");
    const gives = el("b", "ed-pg");
    const sub = el("span", "ed-psub");
    words.append(gives, sub);
    const odds = el("span", "ed-podds");
    const pctText = el("span", "ed-pct dm-num");
    const m = meter(0);
    odds.append(pctText, m);
    const chev = el("span", "ed-chev");
    chev.innerHTML = CHEVRON;
    head.append(pic, words, odds, chev);

    const body = el("div", "ed-pb");
    body.hidden = true;
    const amountBox = el("div", "ed-amount");
    const oddsBox = el("div", "ed-odds");
    const oddsHead = el("div", "ed-oh");
    oddsHead.append(el("span", "", tk("editor.oddsTitle")), el("span", "", tk("editor.oddsWeight")));
    const foot = el("p", "dm-err");
    foot.hidden = true;
    const acts = el("div", "ed-acts");
    const r = {
      el: row, p, kind: "", head, pic: pic.querySelector("canvas")!, gives, sub, pct: pctText, m, body, amountBox, amount: null, foot,
      queue: Promise.resolve(), waiting: 0,
    } as unknown as Row;

    const clear = (): void => {
      r.foot.hidden = true;
      row.classList.remove("err");
      update();
    };
    r.seg = segmented<PrizeKind>({
      aria: tk("editor.kindAria"),
      value: kindOf(p),
      options: KINDS.map((id) => ({ id, label: tk(LABEL[id]) })),
      onChange: (k) => void commit(r, patchFor(k, PRIZE_KINDS[k].def)),
    });
    r.seg.el.classList.add("ed-kinds");
    // every choice of kind carries its picture over its word
    r.seg.el.querySelectorAll<HTMLElement>(".ed-so").forEach((b) => b.prepend(picture(ICON[b.dataset.id as PrizeKind], "ed-kpic")));
    r.weight = numberField({
      label: tk("editor.oddsFree"),
      min: WEIGHT.min,
      max: WEIGHT.max,
      aria: tk("editor.weightAria"),
      onInput: clear,
      onCommit: (n) => void commit(r, { weight: n }),
    });
    r.paid = numberField({
      label: tk("editor.oddsPaid"),
      min: PAID_WEIGHT.min,
      max: PAID_WEIGHT.max,
      aria: tk("editor.paidAria"),
      onInput: clear,
      onCommit: (n) => void commit(r, { paid_weight: n }),
    });
    oddsBox.append(oddsHead, r.weight.el, r.paid.el);
    r.title = textField({ label: tk("editor.name"), value: p.title ?? "", max: PRIZE_TITLE_MAX, onCommit: (v) => void commit(r, { title: v }) });
    r.up = iconBtn("up", { label: tk("editor.up") });
    r.down = iconBtn("down", { label: tk("editor.down") });
    r.rm = button(tk("editor.remove"), "violet", false);
    r.rm.setAttribute("aria-label", tk("editor.removePrize"));
    r.up.addEventListener("click", () => void move(r, "up"));
    r.down.addEventListener("click", () => void move(r, "down"));
    r.rm.addEventListener("click", () => gone.show(tk("editor.askPrizeText"), () => void send(r, () => admin<{ pool: Pool }>("DELETE", `${PRIZES_PATH}/${r.p.id}`))));
    acts.append(r.up, r.down, el("span", "ed-grow"), r.rm);
    body.append(r.seg.el, amountBox, oddsBox, r.title.el, acts, foot);
    row.append(head, body);
    head.addEventListener("click", () => openRow(opened === r ? null : r));
    return r;
  }

  /** puts a row in line with the server's prize: what it gives, its kind, amount, weights and name */
  function paint(r: Row): void {
    const p = r.p;
    const k = kindOf(p);
    const n = k === "empty" ? 0 : p[k];
    r.gives.textContent = tk(GIVES[k], { n });
    r.head.setAttribute("aria-label", p.title ? `${r.gives.textContent} · ${p.title}` : r.gives.textContent);
    r.sub.textContent = p.active ? (p.title ?? "") : tk("editor.inactive");
    r.sub.classList.toggle("ed-warn", !p.active);
    r.sub.hidden = !r.sub.textContent;
    r.el.classList.toggle("off", !p.active);
    if (r.kind !== k) {
      artPic(ICON[k], r.pic);
      r.amount = k === "empty" ? null : numberField({
        label: tk(NOUN[k]),
        min: 1,
        max: PRIZE_KINDS[k].max,
        aria: tk(LABEL[k]),
        onInput: () => {
          r.foot.hidden = true;
          r.el.classList.remove("err");
        },
        onCommit: (v) => void commit(r, patchFor(r.kind as PrizeKind, v)),
      });
      r.amountBox.replaceChildren(...(r.amount ? [r.amount.el] : []));
      r.amountBox.hidden = !r.amount;
      r.kind = k;
    }
    r.seg.set(k);
    // a field the owner is typing in, or one whose save still waits behind this answer, keeps what is in it
    if (r.waiting > 1) return;
    const sync = (f: NumberField | null, v: number): void => {
      if (f && document.activeElement !== f.input && !f.dirty()) f.set(v);
    };
    sync(r.amount, n);
    sync(r.weight, p.weight);
    sync(r.paid, p.paid_weight);
    if (document.activeElement !== r.title.input) r.title.input.value = p.title ?? "";
  }

  /** the chances follow what is typed in the weight fields, before anything is saved */
  function update(): void {
    const all = [...rows.values()];
    const free = (r: Row): number => (r.p.active ? (r.weight.get() ?? r.p.weight) : 0);
    // a bought try never draws a prize the players see at 0 % (the server's rule)
    const paid = (r: Row): number => (free(r) > 0 ? (r.paid.get() ?? r.p.paid_weight) : 0);
    const freeSum = all.reduce((a, r) => a + free(r), 0);
    const paidSum = all.reduce((a, r) => a + paid(r), 0);
    for (const r of all) {
      const share = freeSum ? free(r) / freeSum : 0;
      const bought = paidSum ? paid(r) / paidSum : 0;
      r.m.set(share);
      r.pct.textContent = pct(share);
      r.weight.setHint(pct(share));
      r.paid.setHint(bought ? pct(bought) : tk("editor.oddsNever"));
    }
  }

  /** the tiles: what a free and a bought try give on average, the archive; under them the sectors and what is wrong */
  function sum(p: Pool): void {
    const tiles = el("div", "ed-tiles");
    const tile = (value: string, label: string): HTMLElement => {
      const t = el("div", "ed-tile");
      t.append(el("b", "dm-num", value), el("span", "", label));
      return t;
    };
    tiles.append(tile(two(p.average), tk("editor.tileFree")), tile(two(p.paid_average), tk("editor.tilePaid")), tile(String(p.stock), tk("editor.tileStock")));
    const out: HTMLElement[] = [tiles];
    if (!p.endless && p.tries_per_play > 0 && p.per_free_try !== null) {
      const chain = el("p", "dm-note");
      richText(chain, "editor.avgChain", { n: two(p.per_free_try) });
      out.push(chain);
    }
    const sectors = new Set(p.prizes.map((x) => `${x.videos}/${x.tries}/${x.discount}`)).size;
    const count = el("p", "dm-note ed-count");
    richText(count, "editor.sectorsOf", { n: sectors }, { max: p.sectors_max });
    count.classList.toggle("ed-warn", sectors > p.sectors_max);
    out.push(count);
    if (p.endless) out.push(el("p", "dm-note ed-warn", tk("editor.endless")));
    if (!p.playable) out.push(el("p", "dm-note ed-warn", tk("editor.notPlayable")));
    sums.replaceChildren(...out);
  }

  /** takes the pool the server answered with: rows are added, removed, reordered and repainted to match it */
  function apply(next: Pool): Row[] {
    pool = next;
    sum(next);
    const ids = new Set(next.prizes.map((p) => p.id));
    const fresh: Row[] = [];
    for (const [id, r] of rows) {
      if (ids.has(id)) continue;
      rows.delete(id);
      if (opened === r) opened = null;
      r.el.dataset.gone = "1"; // still fading out: not a place in the list any more
      gsap.to(r.el, { opacity: 0, scale: M.goneScale, duration: time.medium1, ease: ease.in, onComplete: () => r.el.remove() });
    }
    next.prizes.forEach((p, i) => {
      let r = rows.get(p.id);
      if (!r) {
        r = makeRow(p);
        rows.set(p.id, r);
        fresh.push(r);
      }
      r.p = p;
      paint(r);
      r.up.disabled = i === 0;
      r.down.disabled = i === next.prizes.length - 1;
      const places = [...list.children].filter((c) => !(c as HTMLElement).dataset.gone);
      if (places[i] !== r.el) list.insertBefore(r.el, places[i] ?? null); // a row is moved only when it has to be: a focused field keeps its focus
    });
    update();
    return fresh;
  }

  // a change of one prize waits for the one before it: the row is busy (at least busyMinMs, so a quick answer is still seen), a word
  // says it is saved, and on a refusal the row goes back to what the server has and says why
  function send(r: Row, call: () => Promise<{ pool: Pool }>): Promise<boolean> {
    r.waiting += 1;
    r.el.classList.add("ed-busy");
    const job = r.queue.then(async () => {
      if (!rows.has(r.p.id)) return false; // removed while it waited
      const t0 = performance.now();
      r.foot.hidden = true;
      let ok = false;
      try {
        apply((await call()).pool);
        ok = true;
      } catch (e) {
        paint(r);
        update();
        r.foot.textContent = wording(e);
        r.foot.hidden = false;
        r.el.classList.add("err");
        openRow(r);
      }
      await new Promise((go) => setTimeout(go, Math.max(0, editorLook.busyMinMs - (performance.now() - t0))));
      if (ok) toast(tk("editor.saved"));
      return ok;
    }).finally(() => {
      r.waiting -= 1;
      if (!r.waiting) r.el.classList.remove("ed-busy");
    });
    r.queue = job.then(() => undefined);
    return job;
  }
  const commit = (r: Row, patch: Record<string, number | string>): Promise<boolean> => send(r, () => admin<{ pool: Pool }>("PATCH", `${PRIZES_PATH}/${r.p.id}`, patch));
  // the server keeps every prize in its place and swaps what two neighbours hold: the open line follows the prize to its new place
  async function move(r: Row, direction: "up" | "down"): Promise<void> {
    let from = -1;
    const call = (): Promise<{ pool: Pool }> => {
      from = pool.prizes.findIndex((p) => p.id === r.p.id); // where the prize is when its turn comes, after the moves before it
      return admin<{ pool: Pool }>("POST", `${PRIZES_PATH}/${r.p.id}/move`, { direction });
    };
    if (!(await send(r, call))) return;
    const to = rows.get(pool.prizes[from + (direction === "up" ? -1 : 1)]?.id ?? -1);
    if (!to) return;
    openRow(to);
    to.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const add = button(tk("editor.addPrize"), "gold", false);
  addBox.append(add);
  add.addEventListener("click", async () => {
    add.disabled = true;
    note.hidden = true;
    try {
      const [row] = apply((await admin<{ pool: Pool }>("POST", PRIZES_PATH, NEW_PRIZE)).pool);
      if (row) {
        openRow(row);
        gsap.from(row.el, { y: M.rowEnterY, opacity: 0, scale: M.rowEnterScale, duration: time.long1, ease: ease.pop });
        row.el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    } catch (e) {
      note.textContent = wording(e);
      note.hidden = false;
    } finally {
      add.disabled = false;
    }
  });

  apply(first);
  return { el: root };
}
