// «БЫЛО → СТАНЕТ»: the sheet before a save of many numbers at once. It lists only what becomes other, under the names the owner knows,
// and its gold button is the only thing that writes («НАБОР ЦЕЛИКОМ», set.ts; «БАРАБАНЫ», reels.ts).
import { wording } from "../../services/admin";
import type { ChangeGroup } from "../../services/economySet";
import { installEditorStyles } from "../../ui/dom/editorStyles";
import { el, errBox, tk } from "../../ui/dom/parts";
import { button, openSheet } from "../../ui/dom/sheet";
import { notice, noticeError } from "../../ui/notice";

export interface ChangesSheet {
  /** what the save would change (nothing: it says so); null: there is nothing to save yet */
  show(groups: ChangeGroup[] | null): void;
  fail(text: string | null): void;
  close(): void;
}
/** `head`: what stands over the list; `yes`: the gold button; `send` writes; `done` afterwards, also when a save was refused with the
 *  sheet already closed: the page then shows what is really there. */
export function openChanges(o: { title: string; yes: string; head?: HTMLElement; send(): Promise<void>; done(): void }): ChangesSheet {
  installEditorStyles();
  const body = el("div", "ed-ask"), err = errBox(), list = el("div", "ed-changes"), pair = el("div", "ed-pair");
  const no = button(tk("editor.cancel"), "violet"), yes = button(o.yes, "gold");
  pair.append(no, yes);
  if (o.head) body.append(o.head);
  body.append(err.root, list, pair);
  const sheet = openSheet({ title: o.title, body });
  no.addEventListener("click", () => sheet.close());
  yes.addEventListener("click", async () => {
    err.show(null);
    sheet.busy(true);
    try {
      await o.send();
      sheet.close();
      notice("done", tk("editor.saved"));
      o.done();
    } catch (e) {
      if (body.closest(".dm-sheet.on")) return err.show(wording(e));
      // the owner closed the sheet meanwhile: the refusal is said over the editor
      noticeError(e);
      o.done();
    } finally {
      sheet.busy(false);
    }
  });
  return {
    show(groups) {
      list.replaceChildren(...(groups ?? []).flatMap(({ tab, lines }) => [
        el("p", "dm-h", tab),
        ...lines.map((x) => {
          const row = el("p", "ed-change", x.name);
          row.append(el("b", "", `${x.was} → ${x.next}`));
          return row;
        }),
      ]));
      if (groups && !groups.length) list.append(el("p", "dm-note", tk("editor.allSame")));
      list.hidden = !groups;
      yes.disabled = !groups?.length;
    },
    fail: (text) => err.show(text),
    close: () => sheet.close(),
  };
}
