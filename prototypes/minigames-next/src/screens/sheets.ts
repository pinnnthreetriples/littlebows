// The game's bottom sheets: tries shop, stars top-up, "almost enough", "need a key", discount offer. Each paid one
// shows WHAT is bought, the PRICE and the current BALANCE next to its button. Each returns a Promise that resolves
// when the sheet is closed.
import { shellLook } from "../design/parts/shell";
import { openInvoice, tg } from "../core/telegram";
import { ApiError } from "../services/api";
import { buyTries, getWallet, methods, onWallet, packs, refresh, topup, topupPacks } from "../services/game";
import { num, time } from "../services/i18n";
import { toast } from "../ui/dom/toast";
import { button, openSheet, type SheetHandle } from "../ui/dom/sheet";
import { amount, el, errBox, stars, starIcon, summary, tk } from "../ui/dom/parts";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const msg = (e: unknown): string => (e instanceof ApiError && e.status ? e.message : tk("net.error"));

/** Keeps a node showing the live star balance while the sheet is open. */
function liveStars(h: SheetHandle, put: (n: number) => void): void {
  const off = onWallet((w) => put(w.stars));
  void h.done.then(off);
}

/** Opens a Telegram invoice; true when paid. Then re-reads the wallet until `changed` (the server settles late). */
async function pay(url: string, changed: () => boolean): Promise<boolean> {
  const status = await openInvoice(url);
  if (status !== "paid") {
    if (status === "failed" || status === "unsupported") toast(tk("topup.refused"));
    return false;
  }
  for (let i = 0; i < 4; i++) {
    await refresh().catch(() => undefined);
    if (changed()) break;
    await sleep(1000);
  }
  return true;
}

// ---- tries shop ----------------------------------------------------------------------------------------------
export function openShop(): Promise<void> {
  const list = packs();
  const ms = methods();
  let pick = Math.min(1, list.length - 1);
  const body = el("div", "dm-col");
  body.style.setProperty("--dm-col", "none");
  body.appendChild(el("p", "dm-note", tk("shop.note")));

  const group = el("div", "dm-packs");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", tk("shop.choose"));
  const cards = list.map((p, i) => {
    const b = el("button", "dm-pack");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", tk("shop.packAria", { pack: tk("shop.pack", { n: p.count }), stars: p.stars }));
    b.append(el("b", "dm-num", `×${num(p.count)}`), el("span", "", tk("shop.pack", { n: p.count })));
    const pr = el("span", "pr");
    pr.appendChild(stars(p.stars));
    b.appendChild(pr);
    b.addEventListener("click", () => choose(i));
    group.appendChild(b);
    return b;
  });
  body.appendChild(group);

  const w0 = getWallet();
  const sum = summary([
    [tk("pay.get"), document.createTextNode("")],
    [tk("pay.price"), document.createTextNode("")],
    [tk("pay.balance"), stars(w0.stars)],
    [tk("pay.tries"), amount(w0.tries)],
  ]);
  body.appendChild(sum.root);
  const err = errBox();
  body.appendChild(err.root);

  const buyStars = ms.includes("stars") ? button("") : null;
  const buyCrypto = ms.includes("cryptobot") ? button("", "violet") : null;
  if (buyStars) body.appendChild(buyStars);
  if (buyCrypto) body.appendChild(buyCrypto);
  if (!buyStars && !buyCrypto) body.appendChild(el("p", "dm-note", tk("shop.none")));

  const usd = (c: number) => `$${(c / 100).toFixed(2).replace(/\.00$/, "")}`;
  function choose(i: number): void {
    pick = i;
    cards.forEach((c, j) => c.setAttribute("aria-checked", String(i === j)));
    const p = list[i];
    sum.set(0, document.createTextNode(tk("shop.pack", { n: p.count })));
    sum.set(1, stars(p.stars));
    if (buyStars) buyStars.textContent = tk("shop.payStars", { stars: num(p.stars) });
    if (buyCrypto) buyCrypto.textContent = tk("shop.payCrypto", { usd: usd(p.cents) });
    err.show(null);
  }
  choose(pick);

  const sheet = openSheet({ title: tk("shop.title"), body });
  liveStars(sheet, (n) => sum.set(2, stars(n)));
  const offW = onWallet((w) => sum.set(3, amount(w.tries)));
  void sheet.done.then(offW);

  let running = false;
  const run = async (method: "stars" | "cryptobot"): Promise<void> => {
    if (running) return;
    running = true;
    sheet.busy(true);
    err.show(null);
    const p = list[pick];
    const was = getWallet().tries;
    try {
      const r = await buyTries(p.count, method);
      if (!r.url) {
        toast(tk("shop.done", { n: getWallet().tries })); // demo: the wallet already changed
        sheet.close();
      } else if (method === "stars") {
        if (await pay(r.url, () => getWallet().tries !== was)) {
          toast(tk("shop.done", { n: getWallet().tries }));
          sheet.close();
        }
      } else {
        // CryptoBot: paid out of sight; the numbers are re-read when the player returns
        if (/^https:\/\/t\.me\//.test(r.url) && tg?.openTelegramLink) tg.openTelegramLink(r.url);
        else window.open(r.url, "_blank", "noopener");
        toast(tk("shop.cryptoLater"));
        const back = (): void => {
          if (document.visibilityState === "visible") {
            document.removeEventListener("visibilitychange", back);
            void refresh().catch(() => undefined);
          }
        };
        document.addEventListener("visibilitychange", back);
        sheet.close();
      }
    } catch (e) {
      err.show(msg(e));
    } finally {
      running = false;
      sheet.busy(false);
    }
  };
  buyStars?.addEventListener("click", () => void run("stars"));
  buyCrypto?.addEventListener("click", () => void run("cryptobot"));
  return sheet.done;
}

// ---- stars top-up --------------------------------------------------------------------------------------------
/** The pay flow of a top-up of `n` stars on an open sheet; true when paid (the sheet closes). */
async function runTopup(n: number, sheet: SheetHandle, err: { show(m: string | null): void }): Promise<void> {
  err.show(null);
  const was = getWallet().stars;
  try {
    const r = await topup(n);
    if (!r.url || (await pay(r.url, () => getWallet().stars !== was))) {
      toast(tk("topup.done", { n: num(n) }));
      sheet.close();
    }
  } catch (e) {
    err.show(msg(e));
  }
}

export function openTopup(): Promise<void> {
  const list = topupPacks();
  let pick = Math.min(1, list.length - 1);
  const body = el("div", "dm-col");
  body.style.setProperty("--dm-col", "none");
  body.appendChild(el("p", "dm-note", tk("topup.note")));
  const group = el("div", "dm-packs");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", tk("topup.title"));
  const cards = list.map((n, i) => {
    const b = el("button", "dm-pack");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", tk("topup.packAria", { n }));
    const big = el("b");
    big.appendChild(stars(n));
    b.appendChild(big);
    b.addEventListener("click", () => choose(i));
    group.appendChild(b);
    return b;
  });
  body.appendChild(group);
  const sum = summary([
    [tk("pay.get"), document.createTextNode("")],
    [tk("pay.price"), document.createTextNode("")],
    [tk("pay.balance"), stars(getWallet().stars)],
  ]);
  body.append(sum.root);
  const err = errBox();
  body.appendChild(err.root);

  let sheet: SheetHandle | null = null;
  function choose(i: number): void {
    pick = i;
    cards.forEach((c, j) => c.setAttribute("aria-checked", String(i === j)));
    const n = list[i];
    sum.set(0, stars(n));
    sum.set(1, stars(n));
    if (sheet?.cta) sheet.cta.textContent = tk("topup.pay", { n: num(n) });
    err.show(null);
  }
  choose(pick);
  sheet = openSheet({
    title: tk("topup.title"),
    body,
    cta: { label: tk("topup.pay", { n: num(list[pick]) }), onClick: () => runTopup(list[pick], sheet!, err) },
  });
  liveStars(sheet, (n) => sum.set(2, stars(n)));
  return sheet.done;
}

// ---- "almost enough" -----------------------------------------------------------------------------------------
export function openAlmost(need: number): Promise<void> {
  const have = getWallet().stars;
  const missing = Math.max(0, need - have);
  const body = el("div", "dm-col");
  body.style.setProperty("--dm-col", "none");
  const row = el("p", "dm-big");
  const ic = el("span");
  ic.innerHTML = starIcon();
  row.append(amount(have), ic);
  body.appendChild(row);
  body.appendChild(el("p", "dm-note", tk("almost.have", { n: num(have) })));
  const bar = el("div", "dm-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(need));
  bar.setAttribute("aria-valuenow", String(Math.min(have, need)));
  bar.setAttribute("aria-label", tk("almost.of", { have: num(have), need: num(need) }));
  const fill = el("i");
  fill.style.setProperty("--p", String(need > 0 ? Math.min(1, have / need) : 1));
  bar.appendChild(fill);
  body.appendChild(bar);
  const rows: [string, Node, string?][] = [
    [tk("almost.need"), stars(need)],
    [tk("pay.balance"), stars(have)],
  ];
  if (missing > 0) rows.push([tk("almost.left"), document.createTextNode(tk("pay.short", { n: num(missing) })), "short"]);
  const sum = summary(rows);
  body.appendChild(sum.root);
  const err = errBox();
  body.appendChild(err.root);

  if (missing <= 0) {
    const s = openSheet({ title: tk("almost.enough"), body, cta: { label: tk("room.ok") } });
    return s.done;
  }
  const sorted = [...topupPacks()].sort((a, b) => a - b);
  const n = sorted.find((p) => p >= missing) ?? sorted[sorted.length - 1] ?? missing;
  body.insertBefore(el("p", "dm-note", tk("topup.note")), sum.root);
  let sheet: SheetHandle | null = null;
  sheet = openSheet({
    title: tk("almost.title"),
    body,
    cta: { label: tk("almost.topupFor", { n: num(n) }), onClick: () => runTopup(n, sheet!, err) },
  });
  liveStars(sheet, (v) => sum.set(1, stars(v)));
  return sheet.done;
}

// ---- no key --------------------------------------------------------------------------------------------------
const KEY_SVG =
  '<svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="30" cy="48" r="20" fill="var(--c-gold5)" stroke="var(--c-gold10)" stroke-width="4"/>' +
  '<circle cx="30" cy="48" r="8" fill="var(--c-violet14)"/><path d="M48 44h40v10h-8v10h-9V54h-6v8h-9v-8H48z" fill="var(--c-gold5)" stroke="var(--c-gold10)" stroke-width="4" stroke-linejoin="round"/></svg>';

export function openNoKey(): Promise<void> {
  const body = el("div", "dm-col");
  body.style.setProperty("--dm-col", "none");
  const hero = el("div", "dm-hero");
  hero.innerHTML = KEY_SVG;
  body.append(hero, el("p", "dm-note", tk("room.keyOpens")), el("p", "dm-note", tk("room.sellForKey")));
  return openSheet({ title: tk("room.needKey"), body, violet: true, cta: { label: tk("room.ok") } }).done;
}

// ---- discount offer ------------------------------------------------------------------------------------------
export function openOffer(opts: { pct?: number; seconds?: number } = {}): Promise<void> {
  let left = opts.seconds ?? shellLook.offer.defaultSeconds;
  const body = el("div", "dm-col");
  body.style.setProperty("--dm-col", "none");
  const hero = el("div", "dm-hero");
  hero.appendChild(el("p", "dm-tag dm-num", `-${opts.pct ?? shellLook.offer.defaultPct}%`));
  const clock = el("p", "dm-note dm-num");
  const tick = (): void => {
    clock.textContent = tk("offer.left", { time: time(left) });
  };
  tick();
  hero.appendChild(clock);
  body.append(hero, el("p", "dm-note", tk("offer.note")));
  const sheet = openSheet({
    title: tk("offer.title"),
    body,
    cta: {
      label: tk("offer.cta"),
      onClick: () => {
        toast(tk("offer.soon"));
        sheet.close();
      },
    },
  });
  const iv = setInterval(() => {
    left = Math.max(0, left - 1);
    tick();
  }, shellLook.sheets.tickMs);
  void sheet.done.then(() => clearInterval(iv));
  return sheet.done;
}
