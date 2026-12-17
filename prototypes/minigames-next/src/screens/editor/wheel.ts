// The tab «КОЛЕСО»: the ordinary wheel's one shared prize pool. Every prize is a row that saves itself when a field is settled (a rollback and a
// red line when the server refuses), prizes with the same kind and amount share one sector. Rows, fields, the choice of kind and the meter
// are the editor's components; this file only says what is in them and what a change calls.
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

const ICON: Record<PrizeKind, ArtName> = { videos: "ic_video", tries: "ic_ticket", discount: "ic_discount", empty: "ic_empty" };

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

interface Row {
  el: HTMLElement;
  p: Prize;
  m: ReturnType<typeof meter>;
  kind: PrizeKind | "";
  pic: HTMLCanvasElement;
  pct: HTMLElement;
  foot: HTMLElement;
  /** «does not drop: too few videos in the archive» */
  idle: HTMLElement;
  title: TextField;
  fields: HTMLElement;
  seg: Segmented<PrizeKind>;
  amount: NumberField | null;
  weight: NumberField;
  paid: NumberField;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
  rm: HTMLButtonElement;
  busy(on: boolean): void;
  fail(msg: string): void;
}

/** Builds the tab from the server's pool ({ prizes, sectors_max, min_sectors }). */
export function buildWheel(first: Pool): { el: HTMLElement } {
  const root = el("section", "ed-sec ed-wheel");
  const head = el("h2", "dm-h ed-hd", tk("editor.prizesTitle"));
  const count = el("p", "dm-note ed-count");
  const list = el("div", "ed-list");
  const addBox = el("div", "ed-add");
  const sums = el("section", "dm-card ed-sums");
  const note = el("p", "dm-err");
  note.setAttribute("role", "alert");
  note.hidden = true;
  root.append(head, sums, count, list, addBox, note);
  const rows = new Map<number, Row>();
  const gone = ask({ title: tk("editor.askPrizeTitle"), no: tk("editor.cancel"), yes: tk("editor.remove") });
  let pool = first;

  function makeRow(p: Prize): Row {
    const row = el("article", "dm-card ed-row");
    const headLine = el("div", "ed-line");
    const pic = el("span", "ed-pic");
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    pic.append(canvas);
    const pctText = el("span", "ed-pct dm-num");
    const m = meter(0);
    const foot = el("p", "dm-err");
    foot.hidden = true;
    const fields = el("div", "ed-fields ed-flow");
    const idle = el("p", "dm-note ed-warn", tk("editor.inactive"));
    const r = { el: row, p, m, kind: "", pic: canvas, pct: pctText, foot, idle, fields } as unknown as Row;
    r.title = textField({ label: tk("editor.name"), value: p.title ?? "", max: PRIZE_TITLE_MAX, onCommit: (v) => void commit(r, { title: v }) });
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
    r.weight = numberField({
      label: tk("editor.weight"),
      min: WEIGHT.min,
      max: WEIGHT.max,
      aria: tk("editor.weightAria"),
      onInput: clear,
      onCommit: (n) => void commit(r, { weight: n }),
    });
    r.paid = numberField({
      label: tk("editor.paid"),
      min: PAID_WEIGHT.min,
      max: PAID_WEIGHT.max,
      aria: tk("editor.paidAria"),
      onInput: (n) => {
        clear();
        r.paid.setHint(n === 0 ? tk("editor.none") : "");
      },
      onCommit: (n) => void commit(r, { paid_weight: n }),
    });
    r.amount = null;
    r.up = iconBtn("up", { label: tk("editor.up") });
    r.down = iconBtn("down", { label: tk("editor.down") });
    r.rm = iconBtn("rm", { label: tk("editor.removePrize") });
    r.up.addEventListener("click", () => void move(r, "up"));
    r.down.addEventListener("click", () => void move(r, "down"));
    r.rm.addEventListener("click", () => gone.show(tk("editor.askPrizeText"), () => void send(r, () => admin<{ pool: Pool }>("DELETE", `${PRIZES_PATH}/${r.p.id}`))));
    const buttons = el("div", "ed-btns");
    buttons.append(r.up, r.down, r.rm);
    headLine.append(pic, pctText, m, buttons);
    row.append(headLine, idle, r.seg.el, fields, r.title.el, foot);
    r.busy = (on) => {
      row.classList.toggle("ed-busy", on);
      for (const b of [r.up, r.down, r.rm]) b.disabled = on;
      r.seg.off(on);
    };
    r.fail = (msg) => {
      r.foot.textContent = msg;
      r.foot.hidden = false;
      row.classList.add("err");
    };
    return r;
  }

  /** puts a row in line with the server's prize: name, kind, amount, weights */
  function paint(r: Row): void {
    const p = r.p;
    const k = kindOf(p);
    r.el.setAttribute("aria-label", p.title || tk("editor.prizeAria"));
    r.seg.set(k);
    artPic(ICON[k], r.pic);
    if (r.kind !== k) {
      r.amount?.el.remove();
      r.amount =
        k === "empty"
          ? null
          : numberField({
              label: tk(NOUN[k]),
              min: 1,
              max: PRIZE_KINDS[k].max,
              aria: tk(LABEL[k]),
              onInput: () => {
                r.foot.hidden = true;
                r.el.classList.remove("err");
                update();
              },
              onCommit: (n) => void commit(r, patchFor(r.kind as PrizeKind, n)),
            });
      if (r.amount) r.fields.prepend(r.amount.el);
      r.fields.append(r.weight.el, r.paid.el);
      r.kind = k;
    }
    // a field the owner is typing in is not overwritten by an answer about another row
    const sync = (f: NumberField | null, v: number): void => {
      if (f && document.activeElement !== f.input) f.set(v);
    };
    sync(r.amount, p[k as Exclude<PrizeKind, "empty">] as number);
    sync(r.weight, p.weight);
    sync(r.paid, p.paid_weight);
    r.paid.setHint(p.paid_weight === 0 ? tk("editor.none") : "");
    if (document.activeElement !== r.title.input) r.title.input.value = p.title ?? "";
    r.idle.hidden = p.active;
    r.el.classList.toggle("off", !p.active);
  }

  /** the chances follow what is typed in the weight fields, before anything is saved */
  function update(): void {
    const w = (r: Row): number => (r.p.active ? (r.weight.get() ?? r.p.weight) : 0);
    const total = [...rows.values()].reduce((a, r) => a + w(r), 0);
    for (const r of rows.values()) {
      const share = total ? w(r) / total : 0;
      r.m.set(share);
      r.pct.textContent = pct(share);
    }
    const sectors = new Set(pool.prizes.map((p) => `${p.videos}/${p.tries}/${p.discount}`)).size;
    richText(count, "editor.sectorsOf", { n: sectors }, { max: pool.sectors_max });
  }

  /** what the prizes cost: the videos a try gives on average, and the archive they come from */
  function sum(p: Pool): void {
    const lines: [string, number][] = [["editor.avgFree", p.average], ["editor.avgPaid", p.paid_average]];
    if (!p.endless && p.tries_per_play > 0 && p.per_free_try !== null) lines.push(["editor.avgChain", p.per_free_try]);
    const out = lines.map(([key, n]) => {
      const line = el("p", "dm-note");
      richText(line, key, { n: two(n) });
      return line;
    });
    const stock = el("p", "dm-note");
    richText(stock, "editor.stock", { n: p.stock });
    out.push(stock);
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

  // a change of one row: the row waits (its busy state stands for at least busyMinMs, so a quick answer is still seen), a word says it is saved,
  // and on a refusal the row goes back to what the server has and says why
  async function send(r: Row, call: () => Promise<{ pool: Pool }>): Promise<void> {
    const t0 = performance.now();
    r.busy(true);
    r.foot.hidden = true;
    let ok = false;
    try {
      apply((await call()).pool);
      ok = true;
    } catch (e) {
      paint(r);
      update();
      r.fail(wording(e));
    } finally {
      await new Promise((go) => setTimeout(go, Math.max(0, editorLook.busyMinMs - (performance.now() - t0))));
      r.busy(false);
    }
    if (ok) toast(tk("editor.saved"));
  }
  const commit = (r: Row, patch: Record<string, number | string>): Promise<void> => send(r, () => admin<{ pool: Pool }>("PATCH", `${PRIZES_PATH}/${r.p.id}`, patch));
  async function move(r: Row, direction: "up" | "down"): Promise<void> {
    await send(r, () => admin<{ pool: Pool }>("POST", `${PRIZES_PATH}/${r.p.id}/move`, { direction }));
    r.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  const add = button(tk("editor.addPrize"), "gold", false);
  addBox.append(add);
  add.addEventListener("click", async () => {
    add.disabled = true;
    note.hidden = true;
    try {
      const [row] = apply((await admin<{ pool: Pool }>("POST", PRIZES_PATH, NEW_PRIZE)).pool);
      if (row) {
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
