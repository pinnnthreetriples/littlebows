// «НАБОР ЦЕЛИКОМ» of the tab «НАСТРОЙКИ»: a sheet with a field for the text of a set, the list «было → станет» of what it changes, and
// «ПРИМЕНИТЬ», the only thing that writes. «ВЕРНУТЬ КАК БЫЛО» is the same sheet with the set the last one replaced and no field.
import { editorLook } from "../../design/parts/editor";
import { admin, SET_PATH } from "../../services/admin";
import { changes, readSet, type EconomySet, type SetAnswer } from "../../services/economySet";
import { tk } from "../../ui/dom/parts";
import { textField } from "./block";
import { openChanges } from "./changes";

/** `now`: the server's answer of this moment; `back`: the set to go back to (null: the owner pastes one); `applied`: it is written. */
export function openSet(now: SetAnswer, back: EconomySet | null, applied: () => void): void {
  let next = back;
  const read = (text: string): void => {
    next = readSet(text);
    sheet.fail(next || !text.trim() ? null : tk("editor.allBad"));
    show();
  };
  const show = (): void => sheet.show(next && changes(now.set, next));
  const sheet = openChanges({
    title: tk(back ? "editor.allBack" : "editor.allTitle"), yes: tk("editor.allApply"),
    head: back ? undefined : textField({ label: tk("editor.allField"), value: "", lines: editorLook.css.setLines, onInput: read }).el,
    send: async () => void (await admin<SetAnswer>("PUT", SET_PATH, next)),
    done: applied,
  });
  show();
}
