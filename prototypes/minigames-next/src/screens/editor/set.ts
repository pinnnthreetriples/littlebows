// «НАБОР ЦЕЛИКОМ» of the tab «НАСТРОЙКИ»: a sheet with a field for the text of a set, the list «было → станет» of what it changes, and
// «ПРИМЕНИТЬ», the only thing that writes. «ВЕРНУТЬ КАК БЫЛО» is the same sheet with the set the last one replaced and no field.
import { editorLook } from "../../design/parts/editor";
import { admin, SET_PATH, wording } from "../../services/admin";
import { changes, readSet, type EconomySet, type SetAnswer } from "../../services/economySet";
import { installEditorStyles } from "../../ui/dom/editorStyles";
import { el, errBox, tk } from "../../ui/dom/parts";
import { button, openSheet } from "../../ui/dom/sheet";
import { notice, noticeError } from "../../ui/notice";
import { textField } from "./block";

/** `now`: the server's answer of this moment; `back`: the set to go back to (null: the owner pastes one); `applied`: it is written. */
export function openSet(now: SetAnswer, back: EconomySet | null, applied: () => void): void {
  installEditorStyles();
  let next: EconomySet | null = null;
  const body = el("div", "ed-ask"), err = errBox(), list = el("div", "ed-changes"), pair = el("div", "ed-pair");
  const no = button(tk("editor.cancel"), "violet"), yes = button(tk("editor.allApply"), "gold");
  pair.append(no, yes);

  function show(set: EconomySet | null): void {
    next = set;
    const tabs = set ? changes(now.set, set) : [];
    list.replaceChildren(...tabs.flatMap(({ tab, lines }) => [
      el("p", "dm-h", tab),
      ...lines.map((x) => {
        const row = el("p", "ed-change", x.name);
        row.append(el("b", "", `${x.was} → ${x.next}`));
        return row;
      }),
    ]));
    if (set && !tabs.length) list.append(el("p", "dm-note", tk("editor.allSame")));
    list.hidden = !set;
    yes.disabled = !tabs.length;
  }
  function read(text: string): void {
    const set = readSet(text);
    err.show(set || !text.trim() ? null : tk("editor.allBad"));
    show(set);
  }

  if (!back) body.append(textField({ label: tk("editor.allField"), value: "", lines: editorLook.css.setLines, onInput: read }).el);
  body.append(err.root, list, pair);
  show(back);
  const sheet = openSheet({ title: tk(back ? "editor.allBack" : "editor.allTitle"), body });
  no.addEventListener("click", () => sheet.close());
  yes.addEventListener("click", async () => {
    err.show(null);
    sheet.busy(true);
    try {
      await admin<SetAnswer>("PUT", SET_PATH, next);
      sheet.close();
      notice("done", tk("editor.saved"));
      applied();
    } catch (e) {
      if (body.closest(".dm-sheet.on")) return err.show(wording(e));
      // the owner closed the sheet meanwhile: the refusal is said over the editor, and the tabs show what is really there
      noticeError(e);
      applied();
    } finally {
      sheet.busy(false);
    }
  });
}
