// A message's text with its formatting (bold, links, quotes...), as Telegram's entities say.
// Offsets count UTF-16 units, which is what JavaScript strings index by.

import { customEmoji, emojified } from "./emoji.js";

const SCHEMES = ["http:", "https:", "tg:", "mailto:"];
const BLOCKS = new Set(["PRE", "BLOCKQUOTE"]);

export function safeUrl(raw) {
  try {
    const url = new URL(raw, location.href);
    return SCHEMES.includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function wrapper(entity, piece) {
  switch (entity.type) {
    case "bold": return document.createElement("b");
    case "italic": return document.createElement("i");
    case "underline": return document.createElement("u");
    case "strikethrough": return document.createElement("s");
    case "code": {
      const code = document.createElement("code");
      code.dataset.copy = piece;
      return code;
    }
    case "pre": {
      const pre = document.createElement("pre");
      pre.append(document.createElement("code"));
      return pre;
    }
    case "spoiler": {
      const span = document.createElement("span");
      span.className = "spoiler";
      return span;
    }
    case "blockquote":
    case "expandable_blockquote": {
      const quote = document.createElement("blockquote");
      if (entity.type === "expandable_blockquote") quote.className = "fold";
      return quote;
    }
    case "text_link":
    case "url":
    case "email":
    case "mention": return link(entity, piece);
    case "custom_emoji": return customEmoji(entity.custom_emoji_id, "ce"); // its emoji meanwhile
    default: return null; // the rest: their plain text is enough
  }
}

function link(entity, piece) {
  let href = entity.url || piece;
  if (entity.type === "url" && !/^[a-z]+:/i.test(href)) href = `https://${href}`;
  if (entity.type === "email") href = `mailto:${piece}`;
  if (entity.type === "mention") href = `https://t.me/${piece.replace(/^@/, "")}`;
  const safe = safeUrl(href);
  if (!safe) return null;
  const a = document.createElement("a");
  a.href = safe;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function sorted(entities, length) {
  return entities
    .filter((e) => e.length > 0 && e.offset >= 0 && e.offset < length)
    .map((e) => ({ ...e, length: Math.min(e.length, length - e.offset) }))
    .sort((a, b) => a.offset - b.offset || b.length - a.length);
}

// The entities inside `outer`; one that crosses its end is cut, and its rest put back in line.
function inside(outer, rest) {
  const end = outer.offset + outer.length;
  const inner = [];
  while (rest.length && rest[0].offset < end) {
    const next = rest.shift();
    const over = next.offset + next.length - end;
    if (over > 0) {
      inner.push({ ...next, length: next.length - over });
      rest.push({ ...next, offset: end, length: over });
      rest.sort((a, b) => a.offset - b.offset || b.length - a.length);
    } else {
      inner.push(next);
    }
  }
  return inner;
}

function build(text, from, to, entities) {
  const out = document.createDocumentFragment();
  let at = from;
  const rest = [...entities];
  while (rest.length) {
    const entity = rest.shift();
    const inner = inside(entity, rest);
    const end = entity.offset + entity.length;
    if (entity.offset > at) out.append(...emojified(text.slice(at, entity.offset)));
    const piece = text.slice(entity.offset, end);
    const element = wrapper(entity, piece);
    const content = entity.type === "custom_emoji" && element
      ? piece // its own sticker is drawn: the plain emoji meanwhile is not animated
      : build(text, entity.offset, end, inner);
    if (element) {
      (element.tagName === "PRE" ? element.firstChild : element).append(content);
      out.append(element);
    } else {
      out.append(content);
    }
    at = end;
    // A quote or a code block is a line of its own: the line break after it is not one more.
    if (BLOCKS.has(element?.tagName) && text[at] === "\n" && at < to) at += 1;
  }
  if (at < to) out.append(...emojified(text.slice(at, to)));
  return out;
}

export function formatted(text, entities) {
  return build(text, 0, text.length, sorted(entities || [], text.length));
}
