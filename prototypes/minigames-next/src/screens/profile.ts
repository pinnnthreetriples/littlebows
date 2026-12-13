// The profile: a DOM-only scene (real text, any language, screen readers). Balance, top-up, totals, history with
// "load more" (pages as the server sends them, 30 each; rows are content-visibility:auto so 200 stay smooth).
import { back, type Scene } from "../core/nav";
import { user } from "../core/telegram";
import type { HistoryItem } from "../services/api";
import { getWallet, history, isOwner, onWallet, refresh, wasOwner, type Wallet } from "../services/game";
import { date, num, onLang } from "../services/i18n";
import { button, ui } from "../ui/dom/sheet";
import { amount, el, starIcon, tk } from "../ui/dom/parts";
import { installDomStyles } from "../ui/dom/styles";
import { openTopup } from "./sheets";

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const GEAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>';
const EDITOR = "../admin/editor.html";

/** `at` may be an ISO string or epoch seconds / milliseconds. */
function when(at: string | number): string {
  const n = typeof at === "number" ? at : /^\d+(\.\d+)?$/.test(at) ? Number(at) : NaN;
  const d = Number.isNaN(n) ? new Date(at) : new Date(n < 1e11 ? n * 1000 : n);
  return Number.isNaN(d.getTime()) ? "" : date(d);
}

function historyRow(it: HistoryItem): HTMLLIElement {
  const kind = it.kind === "topup" || it.kind === "spin" ? it.kind : "win";
  const label = tk(`hist.${kind}`);
  const li = el("li", "dm-hr");
  const tx = el("div", "tx");
  tx.append(el("b", "", label), el("small", "", when(it.at)));
  const plus = it.amount >= 0;
  const amt = el("span", `dm-amt dm-num ${plus ? "plus" : "minus"}`);
  amt.innerHTML = starIcon();
  amt.prepend(document.createTextNode(`${plus ? "+" : "−"}${num(Math.abs(it.amount))}`));
  li.setAttribute("aria-label", `${label}, ${plus ? "+" : "−"}${Math.abs(it.amount)} ★, ${when(it.at)}`);
  li.append(tx, amt);
  return li;
}

export function profileScene(): Scene {
  installDomStyles();
  const dom = el("div", "dm-screen");
  dom.id = "profile-screen";
  dom.hidden = true;
  dom.setAttribute("role", "region");
  const col = el("div", "dm-col");
  dom.appendChild(col);

  // header
  const top = el("header", "dm-top");
  const bk = el("button", "dm-btn dm-icon back");
  bk.type = "button";
  bk.innerHTML = ARROW;
  bk.addEventListener("click", () => back());
  const h1 = el("h1");
  const slot = el("div", "dm-slot");
  let gear: HTMLButtonElement | null = null;
  // the owner's gear: shown at once if he was the owner last time, confirmed (or taken away) by the server
  const showGear = () => {
    if (gear) return;
    const g = el("button", "dm-btn dm-icon gold");
    g.type = "button";
    g.innerHTML = GEAR;
    g.setAttribute("aria-label", tk("profile.editor"));
    // the editor is a page of its own; Telegram's sign-in travels in the hash
    g.addEventListener("click", () => location.assign(`${EDITOR}${location.search}${location.hash}`));
    slot.appendChild(g);
    gear = g;
  };
  if (wasOwner()) showGear();
  void isOwner().then((yes) => {
    if (yes) showGear();
    else if (gear) {
      gear.remove();
      gear = null;
    }
  });
  top.append(bk, h1, slot);

  // who
  const me = el("section", "dm-card dm-me");
  const av = el("div", "dm-av");
  const name = el("p", "dm-name");
  const who = el("div");
  const walletCap = el("p", "dm-cap");
  who.append(name, walletCap);
  me.append(av, who);

  // balance
  const bal = el("section", "dm-card dm-bal");
  const big = el("p", "dm-big");
  const bigNum = el("bdi", "dm-num");
  const bigStar = el("span");
  bigStar.innerHTML = starIcon();
  big.append(bigNum, bigStar);
  const balCap = el("p", "dm-cap");
  const topupBtn = button("", "gold", false);
  topupBtn.addEventListener("click", () => void openTopup());
  const price = el("p", "dm-note");
  bal.append(big, balCap, topupBtn, price);

  // totals
  const row = el("div", "dm-row3");
  const mini = (): [HTMLElement, HTMLElement, HTMLElement] => {
    const c = el("section", "dm-card dm-mini");
    const v = el("b", "dm-num");
    const l = el("p", "dm-cap");
    c.append(v, l);
    row.appendChild(c);
    return [c, v, l];
  };
  const [, triesV, triesL] = mini();
  const [, keysV, keysL] = mini();
  const [, wonV, wonL] = mini();

  // history
  const hist = el("section", "dm-card");
  const histH = el("h2", "dm-h");
  const list = el("ul", "dm-list");
  const empty = el("div", "dm-empty");
  const emptyB = el("b");
  const emptyP = el("p", "dm-cap");
  empty.append(emptyB, emptyP);
  empty.hidden = true;
  const more = button("", "violet", false);
  more.hidden = true;
  hist.append(histH, list, empty, more);

  // how it works
  const how = el("section", "dm-card");
  const howH = el("h2", "dm-h");
  const steps = el("ol", "dm-steps");
  const howNote = el("p", "dm-cap");
  how.append(howH, steps, howNote);

  col.append(top, me, bal, row, hist, how);
  ui().appendChild(dom);

  let next: number | null = null;
  let loading = false;
  let rows = 0;

  function texts(): void {
    dom.setAttribute("aria-label", tk("profile.title"));
    h1.textContent = tk("profile.title");
    bk.setAttribute("aria-label", tk("room.back"));
    gear?.setAttribute("aria-label", tk("profile.editor"));
    walletCap.textContent = tk("profile.wallet");
    name.textContent = user()?.first_name || tk("profile.player");
    balCap.textContent = tk("profile.stars");
    topupBtn.textContent = tk("profile.topup");
    triesL.textContent = tk("profile.tries");
    keysL.textContent = tk("profile.keys");
    wonL.textContent = tk("profile.won");
    histH.textContent = tk("profile.history");
    emptyB.textContent = tk("hist.emptyTitle");
    emptyP.textContent = tk("profile.historyEmpty");
    more.textContent = tk("profile.loadMore");
    howH.textContent = tk("profile.how");
    steps.replaceChildren(...["profile.how1", "profile.how2", "profile.how3"].map((k) => el("li", "", tk(k))));
    howNote.textContent = tk("profile.howNote");
    const initial = (name.textContent || "?").trim().charAt(0).toUpperCase();
    const photo = user()?.photo_url;
    if (photo) {
      const img = el("img");
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.src = photo;
      img.addEventListener("error", () => av.replaceChildren(document.createTextNode(initial)), { once: true });
      av.replaceChildren(img);
    } else av.textContent = initial;
    av.setAttribute("aria-hidden", "true");
    show(getWallet(), false);
  }

  let lastStars = -1;
  function show(w: Wallet, bump: boolean): void {
    bigNum.textContent = num(w.stars);
    big.setAttribute("aria-label", `${num(w.stars)} ★`);
    price.textContent = tk("profile.spinPrice", { n: num(w.price) });
    triesV.replaceChildren(amount(w.tries));
    keysV.replaceChildren(amount(w.keys));
    wonV.replaceChildren(amount(w.won));
    if (bump && w.stars !== lastStars) {
      big.classList.remove("dm-bump");
      void big.offsetWidth;
      big.classList.add("dm-bump");
    }
    lastStars = w.stars;
  }

  async function page(reset: boolean): Promise<void> {
    if (loading) return;
    loading = true;
    more.disabled = true;
    try {
      const r = await history(reset ? undefined : (next ?? undefined));
      if (reset) {
        list.replaceChildren();
        rows = 0;
      }
      list.append(...r.items.map(historyRow));
      rows += r.items.length;
      next = r.next;
      empty.hidden = rows > 0;
      more.hidden = next == null;
    } finally {
      loading = false;
      more.disabled = false;
    }
  }
  more.addEventListener("click", () => void page(false));

  let off: (() => void) | null = null;
  let offLang: (() => void) | null = null;
  return {
    id: "profile",
    budget: "lobby",
    root: null,
    dom,
    enter() {
      texts();
      off?.();
      off = onWallet((w) => show(w, true));
      offLang?.();
      offLang = onLang(texts);
      void refresh().catch(() => undefined);
      void page(true);
      dom.scrollTop = 0;
      setTimeout(() => (document.activeElement === document.body || !dom.contains(document.activeElement)) && bk.focus({ preventScroll: true }), 0);
    },
    leave() {
      off?.();
      off = null;
      offLang?.();
      offLang = null;
    },
    dispose() {
      this.leave();
      dom.remove();
    },
  };
}
