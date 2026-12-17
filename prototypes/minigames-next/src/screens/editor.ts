// THE OWNER'S EDITOR, opened from the profile's gear (services/owner.ts; it is in the owner's own file of the build).
// A DOM screen over the app that lives in the app's one history (Telegram's Back and the browser's back close it and return to the profile).
// It asks the server at once for everything: 401 and 403 are «not the owner» (a plate says so); anything else is the «no connection»
// screen with a retry. Four tabs, each built when it is first opened: КОЛЕСО (the prize pool, every row saves itself), КОМНАТА
// («save all»), НОВИЧКИ (the scenarios) and НАСТРОЙКИ (every field saves itself). Leaving with unsaved changes asks once.
import { pushOverlay, popOverlay } from "../core/nav";
import { DEMO } from "../services/api";
import { admin, EDITOR_PATH, notOwner, ROOM_PATH, useTransport, type EditorState, type RoomState } from "../services/admin";
import { untilUp } from "../ui/dom/down";
import { installEditorStyles } from "../ui/dom/editorStyles";
import { el, tk } from "../ui/dom/parts";
import { ui } from "../ui/dom/sheet";
import { installDomStyles } from "../ui/dom/styles";
import { ask } from "./editor/confirm";
import { backBtn, tabs } from "./editor/fields";
import { buildNewbies } from "./editor/newbies";
import { buildRoom } from "./editor/room";
import { buildSettings } from "./editor/settings";
import { buildWheel } from "./editor/wheel";
import { pageHead } from "../ui/dom/pageHead";

interface Data {
  room: RoomState;
  editor: EditorState;
}
type Part = { el: HTMLElement; dirty?: () => boolean };
type Tab = "wheel" | "room" | "newbies" | "settings";
const TABS: { id: Tab; text: string }[] = [
  { id: "wheel", text: "editor.tabWheel" }, { id: "room", text: "editor.tabRoom" },
  { id: "newbies", text: "editor.tabNewbies" }, { id: "settings", text: "editor.tabSettings" },
];

const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

let open: Promise<void> | null = null;

/** Opens the editor; resolves when it is closed. Opening it twice gives the same one. */
export function openEditor(): Promise<void> {
  open ??= run().finally(() => (open = null));
  return open;
}

async function run(): Promise<void> {
  installDomStyles();
  installEditorStyles();
  // the bot's build has no demo: the mode test lets the build leave the demo's chunk out
  if (import.meta.env.MODE !== "bot" && DEMO) useTransport((await import("./editor/demo")).demoCall);
  const id = "editor";
  const screen = el("section", "dm-screen ed-screen");
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-label", tk("editor.title"));
  screen.tabIndex = -1;
  const col = el("div", "dm-col");
  const back = backBtn(tk("page.back"));
  const top = el("header", "dm-top");
  // the title is the canvas's waving ribbon over the empty slot (ui/dom/pageHead.ts); the h1 stays for screen readers
  const rib = el("div", "dm-rib");
  top.append(back, el("h1", "dm-vh", tk("editor.title")), rib, el("span", "dm-slot"));
  const loading = el("p", "dm-note", tk("net.loading"));
  col.append(top, loading);
  screen.append(col);
  ui().append(screen);
  screen.focus({ preventScroll: true });
  const dropHead = pageHead(rib, back, tk("editor.title"));

  let closed = false;
  let parts: Partial<Record<Tab, Part>> = {};
  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));
  const close = (): void => {
    if (closed) return;
    closed = true;
    popOverlay(id);
    document.removeEventListener("keydown", onKey);
    screen.remove();
    dropHead();
    finish();
  };
  const leave = ask({ title: tk("editor.askLeaveTitle"), no: tk("editor.stay"), yes: tk("editor.leave") });
  /** `fromNav`: Back already took the editor off the history, so it goes back on while the question is open */
  const tryLeave = (fromNav: boolean): void => {
    if (closed) return;
    if (!Object.values(parts).some((p) => p.dirty?.())) return close();
    if (fromNav) pushOverlay("modal", id, () => tryLeave(true));
    leave.show(tk("editor.askLeaveText"), close);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") tryLeave(false);
  };
  document.addEventListener("keydown", onKey);
  back.addEventListener("click", () => tryLeave(false));
  pushOverlay("modal", id, () => tryLeave(true));

  // both answers are asked for at once; the owner who is not the owner gets the plate
  const load = async (): Promise<Data | "lock" | null> => {
    if (closed) return null;
    try {
      const [room, editor] = await Promise.all([admin<RoomState>("GET", ROOM_PATH), admin<EditorState>("GET", EDITOR_PATH)]);
      return { room, editor };
    } catch (e) {
      if (notOwner(e)) return "lock";
      throw e;
    }
  };
  const data = await untilUp(load);
  loading.remove();
  if (closed || data === null) return done;
  if (data === "lock") {
    col.append(plate());
    return done;
  }

  // a tab is built when it is first opened: its rows and fields are not on the first screen
  const make: Record<Tab, () => Part> = {
    wheel: () => buildWheel(data.editor.pool),
    room: () => buildRoom(data.room),
    newbies: () => buildNewbies(data.editor.scenarios),
    settings: () => buildSettings(data.editor),
  };
  const show = (tab: Tab): void => {
    parts = { ...parts, [tab]: parts[tab] ?? make[tab]() };
    for (const [k, p] of Object.entries(parts) as [Tab, Part][]) {
      if (!p.el.isConnected) col.append(p.el);
      p.el.hidden = k !== tab;
    }
    const now = parts[tab]!.el;
    now.classList.remove("ed-in");
    void now.offsetWidth; // restarts the entrance
    now.classList.add("ed-in");
  };
  const strip = tabs<Tab>({
    aria: tk("editor.title"),
    items: TABS.map((x) => ({ id: x.id, text: tk(x.text) })),
    value: "wheel",
    onChange: show,
  });
  col.append(strip.el);
  show("wheel");
  return done;
}

function plate(): HTMLElement {
  const card = el("section", "dm-card ed-plate");
  const lock = el("span", "ed-lock");
  lock.innerHTML = LOCK;
  card.append(lock, el("h2", "dm-tag", tk("editor.lockTitle")), el("p", "dm-note", tk("editor.lockText")));
  return card;
}
