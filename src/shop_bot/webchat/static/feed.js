// The chat's messages on the page: bubbles, their pictures and buttons, day labels, scrolling.

import { customEmoji, emojified } from "./emoji.js";
import { formatted } from "./text.js";
import { locale, t } from "./i18n.js";

const SVG = "http://www.w3.org/2000/svg";
const CHECK = "M4 12.5 8.5 17 20 6";
const CLOCK = "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z";
const ARROW = "M7 17 17 7M9 7h8v8";
const NEAR_BOTTOM = 120;

function icon(path, className = "") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  if (className) svg.setAttribute("class", className);
  const shape = document.createElementNS(SVG, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

function clock(at) {
  return new Date(at * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
}

function dayOf(at) {
  const date = new Date(at * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayLabel(day) {
  const today = dayOf(Date.now() / 1000);
  if (day === today) return t("today");
  if (day === today - 86400000) return t("yesterday");
  const options = { day: "numeric", month: "long" };
  if (new Date(day).getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return new Date(day).toLocaleDateString(locale(), options);
}

function media(found, alone) {
  const box = document.createElement("div");
  box.className = `media${alone ? " only" : ""}`;
  let element;
  if (found.kind === "photo") {
    element = document.createElement("img");
    element.loading = "lazy";
    element.alt = "";
    element.dataset.zoom = "1";
  } else {
    element = document.createElement("video");
    element.playsInline = true;
    element.preload = "metadata";
    if (found.kind === "animation") {
      element.muted = true;
      element.loop = true;
      element.autoplay = !found.spoiler;
    } else {
      element.controls = !found.spoiler;
    }
  }
  element.src = found.url;
  if (found.kind === "photo") box.style.setProperty("--photo", `url("${found.url}")`); // the blurred sides
  box.append(element);
  if (found.spoiler) {
    box.classList.add("hidden-media");
    const veil = document.createElement("div");
    veil.className = "veil";
    veil.dataset.unveil = "1";
    veil.textContent = t("spoiler");
    box.append(veil);
  }
  return box;
}

// A leading emoji (a flag, an icon) is held to the first word by a no-break space: when the
// label wraps, the emoji stays on the left of it, not alone on a line above.
const LEADING = /^([^\p{L}\p{N}\s]+) (?=\S)/u;

// A button's or a key's label, after its premium icon (if any), as in Telegram.
export function labelled(spec) {
  const icon = spec.icon ? customEmoji(spec.icon, "bi") : null;
  const label = emojified(spec.text.replace(LEADING, "$1\u00a0"));
  return icon ? [icon, ...label] : label;
}

function buttons(rows) {
  const box = document.createElement("div");
  box.className = "rows";
  for (const row of rows) {
    const line = document.createElement("div");
    line.className = "row-b";
    for (const spec of row) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `ib${spec.style ? ` ${spec.style}` : ""}`;
      button.append(...labelled(spec));
      if (spec.data !== undefined) button.dataset.data = spec.data;
      if (spec.url) button.dataset.url = spec.url;
      if (spec.app) button.dataset.app = spec.app;
      if (spec.url || spec.app) button.append(icon(ARROW, "go"));
      line.append(button);
    }
    box.append(line);
  }
  return box;
}

function bubble(id, body) {
  const item = document.createElement("div");
  item.dataset.id = id;
  if (body.at) item.dataset.at = body.at;
  if (body.service) {
    item.className = "msg service";
    const chip = document.createElement("div");
    chip.className = "bubble";
    chip.append(...emojified(body.text || ""));
    item.append(chip);
    return item;
  }
  const rows = body.rows || [];
  item.className = `msg ${body.out ? "in" : "out"}`;
  item.classList.toggle("kbd", rows.length > 0);
  const box = document.createElement("div");
  box.className = "bubble";
  const text = body.text || "";
  if (body.media) {
    item.classList.add("has-media");
    box.append(media(body.media, !text));
  }
  const meta = document.createElement("span");
  meta.className = `meta${body.media && !text ? " on-media" : ""}`;
  meta.append(body.at ? clock(body.at) : ""); // a bot's screens change all the time: no «edited»
  if (!body.out) meta.append(icon(body.pending ? CLOCK : CHECK));
  if (text || !body.media) {
    const words = document.createElement("div");
    words.className = "text";
    words.dir = "auto";
    words.append(formatted(text, body.entities));
    const gap = meta.cloneNode(true); // keeps the time's room at the end of the last line
    gap.className = "meta-gap";
    gap.setAttribute("aria-hidden", "true");
    words.append(gap);
    box.append(words);
  }
  box.append(meta);
  item.append(box);
  if (rows.length) item.append(buttons(rows));
  return item;
}

export class Feed {
  constructor(element, { onUnread }) {
    this.el = element;
    this.onUnread = onUnread;
    this.unread = 0;
    element.addEventListener("scroll", () => {
      if (this.atBottom()) this.setUnread(0);
    }, { passive: true });
  }

  atBottom() {
    const el = this.el;
    return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }

  toBottom(smooth = false) {
    this.el.scrollTo({ top: this.el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    this.setUnread(0);
  }

  setUnread(count) {
    this.unread = count;
    this.onUnread(count, this.atBottom());
  }

  get size() {
    return this.el.querySelectorAll(".msg").length;
  }

  find(id) {
    return this.el.querySelector(`.msg[data-id="${CSS.escape(String(id))}"]`);
  }

  // Draws everything anew: the history after signing in or a reconnect.
  reset(messages) {
    this.el.replaceChildren(...messages.map((m) => bubble(m.id, m.body)));
    this.days();
    this.toBottom();
  }

  // A new or changed message; changes keep their place, new ones go by their id. `swap`: it
  // replaces a screen removed in the same answer, so it does not pop in.
  put(id, body, swap = false) {
    const stick = this.atBottom();
    const fresh = bubble(id, body);
    if (swap) fresh.classList.add("swap");
    const old = this.find(id);
    if (old) {
      old.replaceWith(fresh);
      fresh.style.animation = "none";
    } else {
      const after = [...this.el.querySelectorAll(".msg")].find((m) => Number(m.dataset.id) > id);
      if (after) this.el.insertBefore(fresh, after);
      else this.el.append(fresh);
      if (!stick && body.out) this.setUnread(this.unread + 1);
    }
    this.days();
    if (stick || !body.out) this.toBottom();
  }

  remove(id) {
    const old = this.find(id);
    if (!old) return;
    old.remove();
    this.days();
  }

  // A message the user just sent, shown before the server answers.
  pending(text) {
    const id = `p${Date.now()}`;
    const body = { out: false, text, entities: [], rows: [], at: Date.now() / 1000, pending: true };
    const item = bubble(id, body);
    item.classList.add("pending");
    this.el.append(item);
    this.toBottom();
    return item;
  }

  days() {
    for (const chip of this.el.querySelectorAll(".day")) chip.remove();
    let last = null;
    for (const item of this.el.querySelectorAll(".msg[data-at]")) {
      const day = dayOf(Number(item.dataset.at));
      if (day === last) continue;
      last = day;
      const chip = document.createElement("div");
      chip.className = "day";
      chip.textContent = dayLabel(day);
      item.before(chip);
    }
  }
}
