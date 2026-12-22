// The owner's tools of the previews' page (screens/samples.ts): «+ ПРОБНИК», the buttons of a tile and the sheet that edits one. A
// video or a cover is not uploaded from here: the bot is told to wait for it in the chat. Every change answers with the list.
import { haptic } from "../../core/telegram";
import { DEMO } from "../../services/api";
import { admin, SAMPLES_PATH, useTransport, wording } from "../../services/admin";
import { toChat } from "../../services/session";
import type { Sample, SamplesAnswer } from "../../services/samples";
import { installEditorStyles } from "../../ui/dom/editorStyles";
import { el, errBox, tk } from "../../ui/dom/parts";
import { button, openSheet } from "../../ui/dom/sheet";
import { notice, noticeError } from "../../ui/notice";
import type { SampleTools } from "../samples";
import { onOff, textField } from "./block";
import { ask } from "./confirm";
import { iconBtn } from "./fields";

const MAX = { title: 64, text: 300, lines: 4 }; // not-look: the limits of the server (db/models/samples.py)
type Kind = "new" | "video" | "cover";
const ASK: Record<Kind, [string, string]> = {
  new: ["editor.smAskVideo", "editor.smNewText"],
  video: ["editor.smAskVideo", "editor.smVideoText"],
  cover: ["editor.smAskCover", "editor.smCoverText"],
};

export async function sampleTools(take: (a: SamplesAnswer) => void): Promise<SampleTools> {
  installEditorStyles();
  if (import.meta.env.MODE !== "bot" && DEMO) useTransport((await import("./demo")).demoCall);

  /** The bot waits for the file; the sheet says what to send and closes the app onto the chat. */
  async function wait(kind: Kind, id?: number): Promise<void> {
    try {
      await admin("POST", `${SAMPLES_PATH}/wait`, id === undefined ? { kind } : { kind, id });
    } catch (e) {
      return noticeError(e);
    }
    const [title, text] = ASK[kind];
    const body = el("div", "ed-ask");
    const go = button(tk("editor.smToChat"));
    body.append(el("p", "dm-note", tk(text)), go);
    openSheet({ title: tk(title), body });
    go.addEventListener("click", () => toChat());
  }

  function open(s: Sample): void {
    let visible = s.visible !== false;
    const body = el("div", "ed-ask");
    const title = textField({ label: tk("editor.name"), value: s.title, max: MAX.title });
    const text = textField({ label: tk("editor.smText"), value: s.description, max: MAX.text, lines: MAX.lines });
    const shown = onOff({ aria: tk("editor.smShow"), value: visible, onChange: (on) => (visible = on) });
    const video = button(tk("editor.smVideo"), "violet"), cover = button(tk("editor.smCover"), "violet");
    const files = el("div", "ed-pair");
    files.append(video, cover);
    const err = errBox();
    const ok = button(tk("editor.save"));
    const rm = button(tk("editor.delete"), "violet");
    body.append(title.el, text.el, el("p", "dm-h", tk("editor.smShow")), shown.el, files, err.root, ok, rm);
    const sheet = openSheet({ title: tk("editor.smCard"), body });
    video.addEventListener("click", () => void wait("video", s.id));
    cover.addEventListener("click", () => void wait("cover", s.id));
    ok.addEventListener("click", async () => {
      err.show(null);
      sheet.busy(true);
      try {
        take(await admin<SamplesAnswer>("PATCH", `${SAMPLES_PATH}/${s.id}`, { title: title.input.value.trim(), description: text.input.value.trim(), visible }));
        sheet.close();
        notice("done", tk("editor.saved"));
      } catch (e) {
        err.show(wording(e));
      } finally {
        sheet.busy(false);
      }
    });
    rm.addEventListener("click", () =>
      ask({ title: tk("editor.askSmTitle"), no: tk("editor.cancel"), yes: tk("editor.delete") }).show(`${s.title}. ${tk("editor.askGone")}`, () =>
        void change("DELETE", `/${s.id}`, undefined, "editor.deleted")));
  }

  async function change(method: "POST" | "DELETE", path: string, body: unknown, done?: string): Promise<void> {
    try {
      take(await admin<SamplesAnswer>(method, SAMPLES_PATH + path, body));
      if (done) notice("done", tk(done));
    } catch (e) {
      noticeError(e);
    }
  }

  return {
    open,
    add() {
      const box = el("div", "ed-add");
      const b = button(tk("editor.smAdd"), "gold", false);
      b.addEventListener("click", () => void wait("new"));
      box.append(b);
      return box;
    },
    row(s, i, n) {
      const box = el("div", "sm-tools");
      const up = iconBtn("up", { label: tk("editor.up") }), down = iconBtn("down", { label: tk("editor.down") }), edit = iconBtn("edit", { gold: true, label: tk("editor.smEdit") });
      up.disabled = i === 0;
      down.disabled = i === n - 1;
      const move = (direction: "up" | "down") => (): void => {
        up.disabled = down.disabled = true;
        haptic("press");
        void change("POST", `/${s.id}/move`, { direction });
      };
      up.addEventListener("click", move("up"));
      down.addEventListener("click", move("down"));
      edit.addEventListener("click", () => open(s));
      box.append(up, down, edit);
      return box;
    },
  };
}
