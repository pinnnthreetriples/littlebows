// One message on the page: its bubble, its picture and buttons; the day labels between them.

import { customEmoji, emojified } from "./emoji.js";
import { formatted } from "./text.js";
import { locale, t } from "./i18n.js";
import { motion } from "./motion.js";

const SVG = "http://www.w3.org/2000/svg";
const CHECK = "M4 12.5 8.5 17 20 6";
const CLOCK = "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z";
const ARROW = "M7 17 17 7M9 7h8v8";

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

export function dayOf(at) {
  const date = new Date(at * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayLabel(day) {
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
  if (found.kind === "photo" && motion.on && !element.complete) {
    // a picture that loads while the chat is open fades in; one put back on a reload is just there
    element.classList.add("loading");
    const loaded = () => element.classList.remove("loading");
    element.addEventListener("load", loaded, { once: true });
    element.addEventListener("error", loaded, { once: true });
  }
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

export function bubble(id, body) {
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
