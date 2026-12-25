// The tab «НОВИЧКИ»: the newbies' scenarios, a line each (its name, how many started and got the video); a tap opens it. A scenario
// nobody has played is edited in place (its name and its steps; the video is always the last one) and saved with a button; a played
// one keeps its steps for the statistics and is only switched and copied. Every change answers with all the scenarios.
import { Container } from "pixi.js";
import { editorLook } from "../../design/parts/editor";
import { admin, SCENARIOS_PATH, wording, type Method } from "../../services/admin";
import { GIFTS, goodTitle, NEW_STEPS, noTriesAt, SCENARIO_TITLE_MAX, STEPS, type Gift, type Scenario, type Step } from "../../services/scenarios";
import { notice } from "../../ui/notice";
import { plate } from "../../ui/pixi/frames";
import { label, pressable } from "../../ui/pixi/kit";
import { askSure, askText } from "./ask";
import { pct } from "./fmt";
import { cut, errorBlock, glyph, lines, noteBlock, reveal, segments, settingRow, signButton, textButton, titleBlock, tk, valueBox, type Block } from "./kit";
import { card, Page, type Column, type Host, type Tab } from "./page";

const E = editorLook.px;

interface Draft { title: string; steps: Step[] }
type Answer = { scenarios: Scenario[] };
const LABEL: Record<Step, string> = { try1: "+1", try3: "+3", empty: "editor.kindEmpty", video: "editor.scVideo" };
const name = (s: Step): string => (LABEL[s].startsWith("+") ? LABEL[s] : tk(LABEL[s]));

/** What keeps a draft from being saved ("": nothing). */
function problem(d: Draft): string {
  const at = noTriesAt(d.steps);
  if (at) return tk("editor.scNoTries", { n: at });
  return goodTitle(d.title) ? "" : tk("editor.nameRange", { max: SCENARIO_TITLE_MAX });
}

export function buildNewbies(first: Scenario[], width: number, host: Host): Tab {
  let all = first;
  let opened: number | null = null;
  let err: string | null = null;
  /** the changes not saved yet, by the scenario's id: they stay when another one is saved */
  const drafts = new Map<number, Draft>();
  const places = new Map<number, { y: number; h: number }>();
  const page = new Page(width, host, draw, () => drafts.size > 0);
  const { tap, again, render } = page;

  async function send(method: Method, path: string, body: unknown, done: string, after?: () => void): Promise<boolean> {
    page.busy(true);
    err = null;
    try {
      all = (await admin<Answer>(method, SCENARIOS_PATH + path, body)).scenarios;
      after?.();
      notice("done", tk(done));
      return true;
    } catch (e) {
      err = wording(e);
      return false;
    } finally {
      page.busy(false);
      render();
    }
  }
  /** the draft of a scenario follows what the owner changes: one that equals the saved scenario is no draft */
  function change(s: Scenario, next: Draft): void {
    if (next.title.trim() !== s.title || next.steps.join() !== s.steps.join()) drafts.set(s.id, next);
    else drafts.delete(s.id);
    again();
  }
  async function remove(s: Scenario): Promise<void> {
    if (!(await askSure({ title: tk("editor.askScTitle"), text: `${s.title}. ${tk("editor.askGone")}`, no: tk("editor.cancel"), yes: tk("editor.delete") }))) return;
    void send("DELETE", `/${s.id}`, undefined, "editor.deleted", () => (drafts.delete(s.id), (opened = null)));
  }
  async function add(): Promise<void> {
    const had = new Set(all.map((s) => s.id));
    if (!(await send("POST", "", { title: tk("editor.scNew"), steps: NEW_STEPS }, "editor.scAdded"))) return;
    opened = all.find((s) => !had.has(s.id))?.id ?? null;
    page.fresh = `body:${opened}`;
    render();
    const at = opened === null ? null : places.get(opened);
    if (at) host.show(at.y, at.h);
  }

  /** a line of buttons: the first at the start of the line, the second at its end */
  function buttons(rw: number, a: Container & { w: number }, b?: Container & { w: number }): Block {
    const root = new Container({ label: "buttons" }), h = E.act.h;
    a.position.set(a.w / 2, h / 2);
    root.addChild(a);
    if (b) {
      b.position.set(rw - b.w / 2, h / 2);
      root.addChild(b);
    }
    return { root, h };
  }

  /** what opens under a scenario's line */
  function body(s: Scenario): Block {
    const id = (x: string): string => `${s.id}:${x}`;
    return card(page.w, (c, rw) => {
      const X = lines(rw);
      page.toggle(c, rw, { id: id("on"), title: tk("editor.scOn"), hint: tk("editor.hintScOn"), value: s.enabled, set: (enabled) => void send("PATCH", `/${s.id}`, { enabled }, "editor.saved") });
      const copy = textButton(tk("editor.scCopy"), "cap", tap(() => void send("POST", `/${s.id}/copy`, {}, "editor.scCopied")));
      if (s.locked) {
        // played: its way is only shown
        c.put(noteBlock(rw, s.steps.map(name).join("  →  ")));
        c.put(noteBlock(rw, tk("editor.scLocked")));
        c.put(buttons(rw, copy));
        return;
      }
      const d: Draft = drafts.get(s.id) ?? { title: s.title, steps: [...s.steps] };
      const box = valueBox(d.title || tk("editor.noName"), tap(() => {
        const b = box.getBounds();
        void askText({ x: b.x, y: b.y, width: b.width, height: b.height }, d.title, SCENARIO_TITLE_MAX).then((v) => v !== null && change(s, { ...d, title: v }));
      }), "plain");
      c.put(settingRow(rw, { title: tk("editor.prizeName"), help: page.help(id("name")), control: box }));
      page.hintOf(c, id("name"), tk("editor.hintScName"), rw);

      d.steps.forEach((step, i) => {
        const row = new Container({ label: `step${i}` }), y = E.row.h / 2;
        const n = label(tk("editor.scStep", { n: i + 1 }), "row");
        n.y = y;
        row.addChild(n);
        if (step === "video") {
          // the last step is always the video
          const v = label(name("video"), "hot", { align: "right" });
          v.position.set(X.boxEnd, y);
          row.addChild(v);
        } else {
          const seg = segments(E.step.w, E.seg.kindH, GIFTS.map((g) => ({ id: g, text: name(g) })), step as Gift, (g) => tap(() => change(s, { ...d, steps: d.steps.map((x, k) => (k === i ? g : x)) }))(), E.row.h, false);
          seg.root.position.set(X.boxEnd - E.step.w, y - seg.h / 2);
          const rm = signButton("cross", tap(() => change(s, { ...d, steps: d.steps.filter((_, k) => k !== i) })), d.steps.length <= STEPS.min);
          rm.position.set(X.help, y);
          row.addChild(seg.root, rm);
        }
        c.put({ root: row, h: E.row.h });
      });
      const why = problem(d);
      if (why) c.put(noteBlock(rw, why, true));
      const more = textButton(tk("editor.scAddStep"), "cap", tap(() => change(s, { ...d, steps: [...d.steps.slice(0, -1), "try1", "video"] })), { off: d.steps.length >= STEPS.max });
      const changed = drafts.has(s.id);
      c.put(buttons(rw, more, changed ? textButton(tk("editor.save"), "gold", tap(() =>
        void send("PATCH", `/${s.id}`, { title: d.title.trim(), steps: d.steps }, "editor.saved", () => drafts.delete(s.id))), { off: !!why }) : undefined));
      c.put(buttons(rw, copy, textButton(tk("editor.delete"), "cap", tap(() => void remove(s)))));
    }, E.body.plate);
  }

  /** a scenario: its line (the name, how it went, on or off), and under it (when open) its settings */
  function scenario(s: Scenario): Block {
    const P = E.prize, w = page.w, on = opened === s.id, box = new Container({ label: `scenario${s.id}` });
    const X = lines(w - 2 * E.pad), head = new Container({ label: "head" });
    const mark = glyph(on ? "shut" : "open");
    mark.position.set(E.pad + X.help, P.h / 2);
    const state = label(tk(s.enabled ? "editor.on" : "editor.off"), s.enabled ? "good" : "line", { align: "right" });
    state.position.set(E.pad + X.boxEnd, P.h / 2);
    const room = E.pad + X.boxEnd - P.pctW - E.gap - E.pad;
    const title = cut(s.title + (drafts.has(s.id) ? " •" : ""), "row", room);
    title.position.set(E.pad, P.h / 2 - P.pairUp);
    const stats = cut(s.started ? tk("editor.scStats", { n: s.started, v: s.finished, p: pct(s.finished / s.started) }) : tk("editor.scNone"), "line", room);
    stats.position.set(E.pad, P.h / 2 + P.pairDown);
    head.addChild(plate(w, P.h, on ? E.cardOn : E.card), title, stats, state, mark);
    head.pivot.set(w / 2, P.h / 2);
    head.position.set(w / 2, P.h / 2);
    pressable(head, tap(() => {
      opened = on ? null : s.id;
      page.fresh = on ? null : `body:${s.id}`;
      page.hint = null;
      again();
    }), { scale: P.press, hit: { x: 0, y: 0, w, h: P.h } });
    box.addChild(head);
    if (!on) return { root: box, h: P.h };
    const b = body(s);
    b.root.y = P.h + E.body.top;
    box.addChild(b.root);
    if (page.fresh === `body:${s.id}`) reveal(b.root);
    return { root: box, h: P.h + E.body.top + b.h };
  }

  function draw(col: Column): void {
    const w = page.w;
    places.clear();
    col.put(titleBlock(w, tk("editor.scTitle"), page.help("about")));
    page.hintOf(col, "about", tk("editor.hintScenarios"), w);
    for (const s of all) {
      const y = col.y, b = col.put(scenario(s));
      places.set(s.id, { y, h: b.h });
    }
    if (err) col.put(errorBlock(w, err));
    col.space(E.group - E.gap);
    const more = new Container({ label: "add" });
    const plus = textButton(tk("editor.scAdd"), "gold", tap(() => void add()), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH });
    plus.position.set(w / 2, E.act.addH / 2);
    more.addChild(plus);
    col.put({ root: more, h: E.act.addH });
  }

  render();
  return page;
}
