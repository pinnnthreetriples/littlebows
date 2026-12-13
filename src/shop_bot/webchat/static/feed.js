// The chat's messages on the page: drawn, kept in step with the server, scrolled.

import { bubble, dayLabel, dayOf } from "./bubble.js";
import { enter, transition } from "./motion.js";

const NEAR_BOTTOM = 120;
const FIRST = 20; // messages a chat that opens draws at once; the older ones come when it is idle
const CHUNK = 4; // older messages drawn per idle moment
// A chat longer than this names for its motion only what is in sight and a quarter screen around
// it, not a screen each way: each named message costs the browser a snapshot and its styles.
const LONG = 40;
const idle = window.requestIdleCallback
  ? (work) => requestIdleCallback(work, { timeout: 500 })
  : (work) => setTimeout(work, 50); // Safari before 18.4

// Two bodies of one message show the same: its picture's signed address is renewed every hour.
function same(a, b) {
  const plain = (body) => JSON.stringify({ ...body, media: body.media && { ...body.media, url: "" } });
  return plain(a) === plain(b);
}

// A view-transition-name, and classes for chat.css: the message's side (its snapshot keeps to
// that side) and `swap` when it is drawn anew (its old look fades out faster than the new comes).
function name(item, value, fresh = false) {
  item.style.viewTransitionName = value;
  item.style.viewTransitionClass = `${item.classList.contains("out") ? "out" : "in"}${fresh ? " swap" : ""}`;
  return item;
}

// A kept message whose picture has a new address: the same picture, still shown while it loads.
function renewed(item, body) {
  const img = item.querySelector(".media img");
  const url = body.media?.url;
  if (!img || !url || img.getAttribute("src") === url) return;
  img.src = url;
  img.parentElement.style.setProperty("--photo", `url("${url}")`);
}

export class Feed {
  constructor(element, { onUnread, onChange }) {
    this.el = element;
    this.onUnread = onUnread;
    this.onChange = onChange; // the messages changed: chat.js keeps them for the next reload
    this.unread = 0;
    this.bodies = new Map(); // id → body, of what is shown
    this.from = 0; // px from the bottom to keep while the feed cannot be measured
    this.came = []; // what put() drew since the last change(): it fades in without a transition
    this.older = []; // [{id, body}] above the first drawn message, oldest first: drawn when idle
    this.fills = 0; // which drawing of the older ones is the current one
    element.addEventListener("scroll", () => {
      if (this.atBottom()) this.setUnread(0);
    }, { passive: true });
  }

  atBottom() {
    const el = this.el;
    return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
  }

  // How far the view is from the bottom: 0 when it is there.
  fromBottom() {
    const el = this.el;
    return this.atBottom() ? 0 : Math.round(el.scrollHeight - el.scrollTop - el.clientHeight);
  }

  // Back to where the view was (the bottom, or `from` px above it), once the feed is laid out.
  settle(from = this.from) {
    this.from = from;
    const el = this.el;
    el.scrollTop = el.scrollHeight - el.clientHeight - from;
    this.setUnread(from ? this.unread : 0); // shows «down» when the view is above the bottom
  }

  toBottom(smooth = false) {
    this.from = 0;
    this.el.scrollTo({ top: this.el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    this.setUnread(0);
  }

  setUnread(count) {
    this.unread = count;
    this.onUnread(count, this.atBottom());
  }

  get size() {
    return this.el.querySelectorAll(".msg").length + this.older.length;
  }

  // The last `count` messages shown, oldest first.
  messages(count) {
    const ids = [...this.bodies.keys()].sort((a, b) => a - b).slice(-count);
    return ids.map((id) => ({ id, body: this.bodies.get(id) }));
  }

  find(id) {
    return this.el.querySelector(`.msg[data-id="${CSS.escape(String(id))}"]`);
  }

  // Draws everything anew, nothing popping in: the chat kept from the last visit, or none.
  reset(messages, from = 0) {
    this.bodies = new Map(messages.map((m) => [m.id, m.body]));
    const drawn = this.later(messages, from ? 0 : Math.max(0, messages.length - FIRST));
    this.el.replaceChildren(...drawn.map((m) => bubble(m.id, m.body)));
    this.days();
    this.settle(from);
  }

  // The server's history over what is shown: only what changed is redrawn, in place, and the
  // view keeps its place (the bottom stays the bottom). What is drawn stays drawn; of the rest
  // only the last FIRST are drawn at once (all of them when the view is not at the bottom).
  sync(messages) {
    const from = this.fromBottom();
    for (const chip of this.el.querySelectorAll(".day")) chip.remove();
    let cut = from ? 0 : Math.max(0, messages.length - FIRST);
    const first = Number(this.el.querySelector(".msg")?.dataset.id);
    const drawn = messages.findIndex((m) => m.id >= first);
    if (drawn !== -1) cut = Math.min(cut, drawn);
    const shown = this.later(messages, cut);
    const wanted = new Set(shown.map((m) => String(m.id)));
    for (const item of this.el.querySelectorAll(".msg")) {
      if (!wanted.has(item.dataset.id)) item.remove();
    }
    let before = null; // the message the next one goes after
    for (const { id, body } of shown) {
      let item = this.find(id);
      const kept = this.bodies.get(id);
      if (item && kept && same(kept, body)) renewed(item, body);
      else if (item) item.replaceWith((item = bubble(id, body)));
      else item = bubble(id, body);
      const next = before ? before.nextElementSibling : this.el.firstElementChild;
      if (item !== next) this.el.insertBefore(item, next);
      before = item;
    }
    this.bodies = new Map(messages.map((m) => [m.id, m.body]));
    this.days();
    this.settle(from);
    this.onChange();
  }

  // Keeps the first `cut` messages to be drawn when the page is idle; the rest are drawn now.
  later(messages, cut) {
    this.older = messages.slice(0, cut);
    const mine = ++this.fills;
    const step = () => {
      if (mine !== this.fills || !this.older.length) return;
      const el = this.el;
      const below = el.scrollHeight - el.scrollTop; // the view keeps its distance from the bottom
      el.prepend(...this.older.splice(-CHUNK).map((m) => bubble(m.id, m.body)));
      this.days();
      el.scrollTop = el.scrollHeight - below;
      if (this.older.length) idle(step);
    };
    if (cut) idle(step);
    return messages.slice(cut);
  }

  // A new or changed message: changes keep their place, new ones go by their id.
  put(id, body) {
    const waiting = this.older.find((m) => m.id === id);
    if (waiting) {
      waiting.body = body; // drawn with the older ones
      this.bodies.set(id, body);
      this.onChange();
      return;
    }
    const stick = this.atBottom();
    const fresh = bubble(id, body);
    const old = this.find(id);
    if (old) {
      old.replaceWith(fresh);
    } else {
      const after = [...this.el.querySelectorAll(".msg")].find((m) => Number(m.dataset.id) > id);
      if (after) this.el.insertBefore(fresh, after);
      else this.el.append(fresh);
      if (!stick && body.out) this.setUnread(this.unread + 1);
    }
    this.came.push(fresh);
    this.bodies.set(id, body);
    this.days();
    if (stick || !body.out) this.toBottom();
    this.onChange();
  }

  remove(id) {
    this.bodies.delete(id);
    this.older = this.older.filter((m) => m.id !== id);
    const old = this.find(id);
    if (!old) return;
    old.remove();
    this.days();
    this.onChange();
  }

  // A message the user just sent, shown before the server answers.
  pending(text) {
    const id = `p${Date.now()}`;
    const body = { out: false, text, entities: [], rows: [], at: Date.now() / 1000, pending: true };
    const item = bubble(id, body);
    item.classList.add("pending");
    this.el.append(item);
    this.toBottom();
    enter(item);
    return item;
  }

  // The ops of one answer drawn as one motion (motion.js): what stays glides to its new place,
  // a screen that replaces another grows out of it, what goes fades, what comes rises in.
  // `update` makes the change; `gone` is what it removes besides the ops (the pending message).
  change(ops, update, gone = null) {
    this.came = [];
    return transition(this.el, update, {
      old: () => this.nameOld(ops, gone),
      new: () => this.near().map((m) => {
        return name(m, m.style.viewTransitionName || `m${m.dataset.id}`, this.came.includes(m));
      }),
      came: () => this.came.filter((m) => m.isConnected && this.near().includes(m)),
    });
  }

  // Names what is in sight before the change; a message that goes passes its place to the last
  // one of its side that comes (a section's screen becomes the next section's).
  nameOld(ops, gone) {
    const removed = new Set(ops.filter((op) => op.op === "del").map((op) => String(op.id)));
    const added = ops.filter((op) => op.op === "msg" && !removed.has(String(op.id)) && !this.find(op.id));
    const near = this.near();
    for (const item of near) name(item, `m${item.dataset.id}`);
    for (const side of ["in", "out"]) {
      const from = near.filter((m) => m.classList.contains(side) && (m === gone || removed.has(m.dataset.id)));
      const to = added.filter((op) => (op.body.out ? "in" : "out") === side);
      if (from.length && to.length) name(from.at(-1), `m${to.at(-1).id}`);
    }
    return near;
  }

  // The messages in sight and a screen's height around it (a quarter of it in a long chat):
  // those a change can move into sight.
  near() {
    const box = this.el.getBoundingClientRect();
    const items = [...this.el.querySelectorAll(".msg")].reverse();
    const reach = box.height * (items.length > LONG ? 0.25 : 1);
    const found = [];
    for (const item of items) {
      const rect = item.getBoundingClientRect();
      if (rect.bottom < box.top - reach) break;
      if (rect.top < box.bottom + reach) found.push(item);
    }
    return found.reverse();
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
