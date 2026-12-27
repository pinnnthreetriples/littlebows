// The editor's one question: a sheet with a title, a line of words and two buttons (the safe one first, the one that does it second,
// violet). Leaving with unsaved changes, removing a prize and removing a sector that holds stars all ask through it.
import { button, openSheet } from "../../ui/dom/sheet";
import { el } from "../../ui/dom/parts";

export interface Question {
  /** shows the question; `then` runs when the owner chooses «yes» (the sheet is closed by then) */
  show(text: string, then: () => void): void;
}

export function ask(o: { title: string; no: string; yes: string; danger?: boolean }): Question {
  return {
    show(text, then) {
      const body = el("div", "ed-ask");
      const stay = button(o.no);
      const go = button(o.yes, o.danger ? "danger" : "violet");
      body.append(el("p", "dm-note", text), stay, go);
      const sheet = openSheet({ title: o.title, body });
      stay.addEventListener("click", () => sheet.close());
      let fired = false;
      go.addEventListener("click", () => {
        if (fired) return;
        fired = true;
        stay.disabled = true;
        go.disabled = true;
        sheet.close();
        then();
      });
    },
  };
}
