// The tab «НОВИЧКИ»: the newbies' scenarios, a card each. A scenario nobody has played is edited in place (its name and its steps; the
// video is always the last one) and saved with a button; a played one keeps its steps for the statistics and is only switched and
// copied. Every change answers with all the scenarios.
import { admin, SCENARIOS_PATH, wording, type Method } from "../../services/admin";
import { GIFTS, goodTitle, NEW_STEPS, noTriesAt, SCENARIO_TITLE_MAX, STEPS, type Gift, type Scenario, type Step } from "../../services/scenarios";
import { el, tk } from "../../ui/dom/parts";
import { button } from "../../ui/dom/sheet";
import { toast } from "../../ui/dom/toast";
import { block, onOff, textField } from "./block";
import { ask } from "./confirm";
import { iconBtn, segmented } from "./fields";
import { pct, richText } from "./fmt";

interface Draft {
  title: string;
  steps: Step[];
}
type Answer = { scenarios: Scenario[] };
const LABEL: Record<Step, string> = { try1: "+1", try3: "+3", empty: "editor.kindEmpty", video: "editor.scVideo" };
const name = (s: Step): string => (LABEL[s].startsWith("+") ? LABEL[s] : tk(LABEL[s]));

/** What keeps a draft from being saved ("": nothing). */
function problem(d: Draft): string {
  const at = noTriesAt(d.steps);
  if (at) return tk("editor.scNoTries", { n: at });
  return goodTitle(d.title) ? "" : tk("editor.nameRange", { max: SCENARIO_TITLE_MAX });
}

export function buildNewbies(first: Scenario[]): { el: HTMLElement; dirty(): boolean } {
  const root = el("section", "ed-sec ed-newbies");
  const list = el("div", "ed-list");
  const addBox = el("div", "ed-add");
  const add = button(tk("editor.scAdd"), "gold", false);
  addBox.append(add);
  const about = el("section", "dm-card ed-sums");
  about.append(el("p", "dm-note", tk("editor.scNote")));
  root.append(el("h2", "dm-h ed-hd", tk("editor.scTitle")), about, list, addBox);

  let all = first;
  /** the changes not saved yet, by the scenario's id: they stay when another one is saved */
  const drafts = new Map<number, Draft>();
  const gone = ask({ title: tk("editor.askScTitle"), no: tk("editor.cancel"), yes: tk("editor.delete") });

  async function send(method: Method, path: string, body: unknown, done: string, after?: () => void): Promise<void> {
    root.classList.add("ed-wait");
    try {
      all = (await admin<Answer>(method, SCENARIOS_PATH + path, body)).scenarios;
      after?.();
      paint();
      toast(tk(done));
    } catch (e) {
      paint(); // a switch the server refused goes back
      toast(wording(e));
    } finally {
      root.classList.remove("ed-wait");
    }
  }

  function stats(s: Scenario): HTMLElement {
    const p = el("p", "dm-note");
    if (s.started) richText(p, "editor.scStats", { n: s.started, v: s.finished, p: pct(s.finished / s.started) });
    else p.textContent = tk("editor.scNone");
    return p;
  }

  /** one step: its number, the buttons and what it gives */
  function stepRow(steps: Step[], i: number, change: (next: Step[]) => void): HTMLElement {
    const row = el("div", "ed-step");
    const line = el("div", "ed-line");
    line.append(el("span", "dm-cap ed-grow", tk("editor.scStep", { n: i + 1 })));
    if (steps[i] === "video") {
      line.append(el("b", "dm-h", name("video")));
      row.append(line);
      return row;
    }
    const gifts = steps.length - 1;
    const swap = (to: number) => (): void => {
      const next = [...steps];
      [next[i], next[to]] = [next[to], next[i]];
      change(next);
    };
    const up = iconBtn("up", { label: tk("editor.up") }), down = iconBtn("down", { label: tk("editor.down") }), rm = iconBtn("rm", { label: tk("editor.scRemoveStep", { n: i + 1 }) });
    up.disabled = i === 0;
    down.disabled = i === gifts - 1;
    rm.disabled = steps.length <= STEPS.min;
    up.addEventListener("click", swap(i - 1));
    down.addEventListener("click", swap(i + 1));
    rm.addEventListener("click", () => change(steps.filter((_, k) => k !== i)));
    const btns = el("div", "ed-btns");
    btns.append(up, down, rm);
    line.append(btns);
    const kind = segmented<Gift>({
      aria: tk("editor.scStep", { n: i + 1 }),
      value: steps[i] as Gift,
      options: GIFTS.map((id) => ({ id, label: name(id) })),
      onChange: (g) => change(steps.map((s, k) => (k === i ? g : s))),
    });
    kind.el.classList.add("ed-three");
    row.append(line, kind.el);
    return row;
  }

  function editable(s: Scenario, into: HTMLElement): void {
    const d: Draft = drafts.get(s.id) ?? { title: s.title, steps: [...s.steps] };
    const err = el("p", "dm-err");
    err.setAttribute("role", "status");
    const ok = button(tk("editor.save"));
    const check = (): void => {
      const changed = d.title.trim() !== s.title || d.steps.join() !== s.steps.join();
      if (changed) drafts.set(s.id, d);
      else drafts.delete(s.id);
      err.textContent = problem(d);
      err.hidden = !err.textContent;
      ok.disabled = !changed || !!err.textContent;
    };
    const title = textField({ label: tk("editor.name"), value: d.title, onInput: (v) => ((d.title = v), check()) });
    const steps = el("div", "ed-steps");
    const draw = (): void => {
      steps.replaceChildren(...d.steps.map((_, i) => stepRow(d.steps, i, (next) => ((d.steps = next), draw(), check()))));
      more.disabled = d.steps.length >= STEPS.max;
    };
    const more = button(tk("editor.scAddStep"), "violet", false);
    more.addEventListener("click", () => ((d.steps = [...d.steps.slice(0, -1), "try1", "video"]), draw(), check()));
    ok.addEventListener("click", () =>
      void send("PATCH", `/${s.id}`, { title: d.title.trim(), steps: d.steps }, "editor.saved", () => drafts.delete(s.id)));
    const addStep = el("div", "ed-add");
    addStep.append(more);
    into.append(title.el, el("p", "dm-h", tk("editor.scSteps")), steps, addStep, err, ok);
    draw();
    check();
  }

  function card(s: Scenario): HTMLElement {
    const sw = onOff({
      aria: s.title,
      value: s.enabled,
      onChange: (enabled) => void send("PATCH", `/${s.id}`, { enabled }, "editor.saved"),
    });
    const body = el("div", "ed-sec");
    if (s.locked) {
      const line = el("p", "dm-note ed-way");
      s.steps.forEach((x) => line.append(el("bdi", "", name(x))));
      body.append(line, el("p", "dm-note", tk("editor.scLocked")));
    } else editable(s, body);
    const copy = button(tk("editor.scCopy"), "violet");
    copy.addEventListener("click", () => void send("POST", `/${s.id}/copy`, {}, "editor.scCopied"));
    const foot = el("div", "ed-pair");
    foot.append(copy);
    if (!s.locked) {
      const rm = button(tk("editor.delete"), "violet");
      rm.addEventListener("click", () => gone.show(`${s.title}. ${tk("editor.askGone")}`, () =>
        void send("DELETE", `/${s.id}`, undefined, "editor.deleted", () => drafts.delete(s.id))));
      foot.append(rm);
    }
    const b = block(s.title, sw.el, stats(s), body, foot);
    b.el.dataset.id = String(s.id);
    return b.el;
  }

  const paint = (): void => list.replaceChildren(...all.map(card));
  add.addEventListener("click", () =>
    void send("POST", "", { title: tk("editor.scNew"), steps: NEW_STEPS }, "editor.scAdded").then(() => list.lastElementChild?.scrollIntoView({ block: "start", behavior: "smooth" })));
  paint();
  return { el: root, dirty: () => drafts.size > 0 };
}
