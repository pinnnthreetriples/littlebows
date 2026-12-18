// The tab «КОМНАТА»: the star wheel of the secret room. The owner edits the sectors (stars and weight), the price of a spin and the
// star packs and the stars withdrawal (window in days, least balance), sees the chance of every sector and the average win of a key, and saves everything at once (PUT /api/admin/room).
import gsap from "gsap";
import { editorLook } from "../../design/parts/editor";
import { ease, time } from "../../design/tokens";
import { admin, NEW_SECTOR, ROOM_PATH, wording, type RoomState } from "../../services/admin";
import { button } from "../../ui/dom/sheet";
import { toast } from "../../ui/dom/toast";
import { el, tk } from "../../ui/dom/parts";
import { ask } from "./confirm";
import { chip, iconBtn, meter, numberField, type NumberField } from "./fields";
import { one, pct, richText } from "./fmt";

const M = editorLook.motion;

interface Row {
  el: HTMLElement;
  m: ReturnType<typeof meter>;
  n: HTMLElement;
  pct: HTMLElement;
  stars: NumberField;
  weight: NumberField;
  rm: HTMLButtonElement;
}
interface Snapshot {
  sectors: { stars: number | null; weight: number | null }[];
  spin_price: number | null;
  packs: number[];
  withdraw_days: number | null;
  withdraw_min: number | null;
}

/** Builds the tab from the server's answer ({ sectors, spin_price, packs, withdraw_days, withdraw_min, limits }). */
export function buildRoom(state: RoomState): { el: HTMLElement; dirty(): boolean } {
  const L = state.limits;
  const root = el("section", "ed-sec ed-room");
  const heads = [tk("editor.roomSectors"), tk("editor.roomSpin"), tk("editor.roomPacks"), tk("editor.roomWithdraw")].map((t) => el("h2", "dm-h ed-hd", t));
  const count = el("p", "dm-note ed-count");
  const list = el("div", "ed-list");
  const addBox = el("div", "ed-add");
  const priceCard = el("section", "dm-card");
  const packsCard = el("section", "dm-card");
  const withdrawCard = el("section", "dm-card");
  const chips = el("div", "ed-chips");
  const addRow = el("div", "ed-addrow");
  const dock = el("section", "dm-card ed-dock");
  const avg = el("p", "dm-note");
  const note = el("p", "dm-err");
  note.setAttribute("role", "alert");
  note.hidden = true;
  const save = button(tk("editor.save"));
  dock.append(avg, note, save);
  packsCard.append(heads[2], chips, addRow);
  priceCard.append(heads[1]);
  withdrawCard.append(heads[3]);
  root.append(heads[0], count, list, addBox, priceCard, packsCard, withdrawCard, dock);

  let saved = "";
  let saving = false;
  let packs = [...state.packs];
  const rows: Row[] = [];
  const cut = ask({ title: tk("editor.askSectorTitle"), no: tk("editor.cancel"), yes: tk("editor.remove") });

  // ---- the sectors ------------------------------------------------------------------------------------------------------
  function makeRow(s: { stars: number; weight: number }): Row {
    const row = el("article", "dm-card ed-row");
    const headLine = el("div", "ed-line");
    const n = el("span", "ed-n dm-num");
    const pctText = el("span", "ed-pct dm-num");
    const m = meter(0);
    const onInput = (): void => void update();
    const stars = numberField({
      label: tk("editor.stars"),
      hint: s.stars === 0 ? tk("editor.empty") : "",
      min: 0,
      max: L.stars_max,
      value: s.stars,
      aria: tk("editor.starsAria"),
      onInput,
    });
    const weight = numberField({ label: tk("editor.weight"), min: 0, max: L.weight_max, value: s.weight, aria: tk("editor.sectorWeightAria"), onInput });
    const rm = iconBtn("rm", { label: tk("editor.removeSector") });
    const r: Row = { el: row, m, n, pct: pctText, stars, weight, rm };
    rm.addEventListener("click", () => {
      const have = stars.get();
      if (have) cut.show(tk("editor.askSectorText", { n: have }), () => remove(r)); // an empty sector goes without asking
      else remove(r);
    });
    const fields = el("div", "ed-fields");
    fields.append(stars.el, weight.el);
    const btns = el("div", "ed-btns");
    btns.append(rm);
    headLine.append(n, pctText, m, btns);
    row.append(headLine, fields);
    return r;
  }
  function remove(r: Row): void {
    if (rows.length <= L.sectors_min) return;
    rows.splice(rows.indexOf(r), 1);
    gsap.to(r.el, { opacity: 0, scale: M.goneScale, duration: time.medium1, ease: ease.in, onComplete: () => r.el.remove() });
    update();
  }
  const add = button(tk("editor.addSector"), "gold", false);
  addBox.append(add);
  add.addEventListener("click", () => {
    if (rows.length >= L.sectors_max) return;
    const r = makeRow(NEW_SECTOR);
    rows.push(r);
    list.append(r.el);
    gsap.from(r.el, { y: M.rowEnterY, opacity: 0, scale: M.rowEnterScale, duration: time.long1, ease: ease.pop });
    update();
    r.el.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  for (const s of state.sectors) {
    const r = makeRow(s);
    rows.push(r);
    list.append(r.el);
  }

  // ---- the price of a spin ----------------------------------------------------------------------------------------------
  const price = numberField({
    label: tk("editor.price"),
    hint: tk("editor.priceHint"),
    min: 1,
    max: L.price_max,
    value: state.spin_price,
    aria: tk("editor.priceAria"),
    onInput: () => void update(),
  });
  priceCard.append(price.el);

  // ---- the packs --------------------------------------------------------------------------------------------------------
  const plus = iconBtn("inc", { gold: true, label: tk("editor.packAdd") });
  const pack = numberField({ label: tk("editor.packNew"), hint: tk("editor.packHint"), min: 1, max: L.pack_max, placeholder: "100", aria: tk("editor.packAria") });
  addRow.append(pack.el, plus);
  function drawChips(fresh?: number): void {
    chips.replaceChildren(...packs.map((n) => chip(n, () => dropPack(n))));
    for (const c of chips.children) c.querySelector<HTMLButtonElement>(".ed-x")!.disabled = packs.length <= 1;
    if (fresh !== undefined) {
      const made = [...chips.children].find((c) => c.firstChild?.textContent === String(fresh));
      if (made) gsap.from(made, { scale: M.chipFrom, duration: time.long2, ease: ease.popStrong });
    }
    update();
  }
  function dropPack(n: number): void {
    packs = packs.filter((v) => v !== n);
    drawChips();
  }
  function addPack(): void {
    const n = pack.get();
    if (n === null) return pack.fail(pack.input.value === "" ? tk("editor.enter") : tk("editor.range", { min: 1, max: L.pack_max }));
    if (packs.includes(n)) return pack.fail(tk("editor.packDup"));
    if (packs.length >= L.packs_max) return pack.fail(tk("editor.packMax", { n: L.packs_max }));
    packs = [...packs, n].sort((a, b) => a - b);
    pack.set(null);
    drawChips(n);
  }
  plus.addEventListener("click", addPack);
  pack.input.addEventListener("keydown", (e) => e.key === "Enter" && addPack());

  // ---- the stars withdrawal: the window in days and the least balance ----------------------------------------------------
  const days = numberField({
    label: tk("editor.withdrawDays"),
    hint: tk("editor.withdrawDaysHint"),
    min: 1,
    max: L.withdraw_days_max,
    value: state.withdraw_days,
    aria: tk("editor.withdrawDaysAria"),
    onInput: () => void update(),
  });
  const least = numberField({
    label: tk("editor.withdrawMin"),
    hint: tk("editor.withdrawMinHint"),
    min: 1,
    max: L.withdraw_min_max,
    value: state.withdraw_min,
    aria: tk("editor.withdrawMinAria"),
    onInput: () => void update(),
  });
  withdrawCard.append(days.el, least.el);

  // ---- what is shown and what can be pressed, recomputed on every change ------------------------------------------------
  const snapshot = (): Snapshot => ({
    sectors: rows.map((r) => ({ stars: r.stars.get(), weight: r.weight.get() })),
    spin_price: price.get(),
    packs,
    withdraw_days: days.get(),
    withdraw_min: least.get(),
  });
  const dirty = (): boolean => JSON.stringify(snapshot()) !== saved;
  function update(): Snapshot {
    const s = snapshot();
    const total = s.sectors.reduce((a, x) => a + (x.weight ?? 0), 0);
    let mean = 0;
    rows.forEach((r, i) => {
      const w = s.sectors[i].weight ?? 0;
      const share = total ? w / total : 0;
      mean += (s.sectors[i].stars ?? 0) * share;
      r.n.textContent = String(i + 1);
      r.m.set(share);
      r.pct.textContent = pct(share);
      r.stars.setHint(s.sectors[i].stars === 0 ? tk("editor.empty") : "");
      r.rm.disabled = rows.length <= L.sectors_min;
    });
    richText(count, "editor.sectorsOf", { n: rows.length }, { max: L.sectors_max });
    add.disabled = rows.length >= L.sectors_max;
    richText(avg, "editor.avg", { n: one(mean) });
    const valid = s.sectors.every((x) => x.stars !== null && x.weight !== null) && total > 0 && s.spin_price !== null && s.withdraw_days !== null && s.withdraw_min !== null;
    save.disabled = !(valid && dirty() && !saving);
    return s;
  }

  // ---- saving: everything at once; the server's text stands in the red line as it came ----------------------------------
  save.addEventListener("click", async () => {
    if (saving || save.disabled) return;
    const body = snapshot();
    saving = true;
    note.hidden = true;
    save.disabled = true;
    save.textContent = tk("editor.saving");
    try {
      applyServer(await admin<RoomState>("PUT", ROOM_PATH, body));
      toast(tk("editor.saved"));
    } catch (e) {
      note.textContent = wording(e);
      note.hidden = false;
    } finally {
      saving = false;
      save.textContent = tk("editor.save");
      update();
    }
  });
  /** takes the server's answer as the saved state (it may have normalised something): the rows follow it */
  function applyServer(r: RoomState): void {
    rows.forEach((x, i) => {
      if (!r.sectors[i]) return;
      x.stars.set(r.sectors[i].stars);
      x.weight.set(r.sectors[i].weight);
    });
    price.set(r.spin_price);
    days.set(r.withdraw_days);
    least.set(r.withdraw_min);
    packs = [...r.packs];
    drawChips();
    saved = JSON.stringify(snapshot());
  }

  drawChips();
  saved = JSON.stringify(snapshot());
  update();
  return { el: root, dirty };
}
