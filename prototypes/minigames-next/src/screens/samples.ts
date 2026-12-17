// THE PREVIEWS («Пробники»), a page of its own that the bot opens at /next/?p=samples (services/samples.ts): a column of covers; a
// tap opens the sheet where the video plays, with «Купить видео», which opens the regular videos in the chat. The video is
// asked for only when its sheet opens and dropped when it closes. The head is the game's (ui/dom/pageHead.ts). An admin
// also sees the hidden ones and gets the tools of the editor (screens/editor/samples.ts, the owner's own file).
import { Container } from "pixi.js";
import type { Scene } from "../core/nav";
import { haptic, inClient } from "../core/telegram";
import { wording } from "../services/api";
import { ownerTools } from "../services/owner";
import { toGame } from "../services/reload";
import { session, toChat } from "../services/session";
import { askedSample, freshSample, samplesPage, takeSamples, type Sample, type SamplesAnswer } from "../services/samples";
import { el, tk } from "../ui/dom/parts";
import { pageHead } from "../ui/dom/pageHead";
import { installSamplesStyles } from "../ui/dom/samplesStyles";
import { button, openSheet, ui } from "../ui/dom/sheet";
import { installDomStyles } from "../ui/dom/styles";
import { toast } from "../ui/dom/toast";

/** What the owner's file adds to the page. */
export interface SampleTools {
  /** «+ ПРОБНИК» over the list */
  add(): HTMLElement;
  /** the buttons under a tile: up, down, edit */
  row(s: Sample, i: number, n: number): HTMLElement;
  open(s: Sample): void;
}
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

async function watch(asked: Sample): Promise<void> {
  let s = asked;
  try {
    s = await freshSample(asked);
  } catch (e) {
    return toast(wording(e));
  }
  const body = el("div", "sm-view");
  const video = el("video");
  video.controls = true;
  video.playsInline = true;
  video.preload = "none";
  if (s.cover) video.poster = s.cover;
  video.src = s.video;
  const buy = button(tk("samples.buy"));
  body.append(video);
  if (s.description) body.append(el("p", "sm-text", s.description));
  body.append(el("p", "dm-note", tk("samples.note")), buy);
  const sheet = openSheet({ title: s.title, body });
  // it starts by itself where the client allows sound without a tap; elsewhere the player's own button starts it
  video.play().catch(() => undefined);
  let bought = false;
  buy.addEventListener("click", () => {
    bought = true;
    sheet.close();
  });
  await sheet.done;
  video.pause();
  video.removeAttribute("src");
  video.load(); // drops what was downloaded
  if (bought) toChat(samplesPage().buy_url);
}

function tile(s: Sample): HTMLElement {
  const item = el("li", `sm-item${s.visible === false ? " off" : ""}`);
  item.dataset.id = String(s.id);
  const b = el("button", "sm-tile");
  b.type = "button";
  if (s.cover) {
    const img = el("img");
    img.src = s.cover;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", () => img.remove()); // a lost cover: no broken picture
    b.append(img);
  }
  const mark = el("span", "sm-mark");
  mark.innerHTML = PLAY;
  b.append(mark, el("span", "sm-name", s.title));
  b.addEventListener("click", () => {
    haptic("press");
    void watch(s);
  });
  item.append(b);
  return item;
}

/** The page as the app's one scene: an empty canvas part (the head is drawn over it) and the DOM page. */
export function samplesScene(): Scene {
  const dom = el("main", "dm-screen");
  const col = el("div", "dm-col");
  const back = el("button", "dm-back");
  const rib = el("div", "dm-rib");
  const addBox = el("div");
  const hint = el("p", "dm-note sm-hint");
  const list = el("ul", "dm-list sm-list");
  let tools: SampleTools | null = null;

  function draw(): void {
    const { samples } = samplesPage();
    hint.textContent = tk(samples.length ? "samples.hint" : "samples.empty");
    list.replaceChildren(
      ...samples.map((s, i) => {
        const item = tile(s);
        if (s.visible === false && tools) item.firstElementChild!.append(el("span", "sm-tag", tk("editor.smHidden")));
        if (tools) item.append(tools.row(s, i, samples.length));
        return item;
      }),
    );
  }
  async function owner(): Promise<void> {
    const o = await ownerTools();
    if (!o) return;
    tools = await o.sampleTools((a: SamplesAnswer) => {
      takeSamples(a);
      draw();
    });
    addBox.replaceChildren(tools.add());
    draw();
    const asked = samplesPage().samples.find((s) => s.id === askedSample());
    if (asked) tools.open(asked);
  }

  return {
    id: "samples",
    budget: "lobby",
    root: new Container({ label: "samples" }),
    dom,
    async prepare() {
      installDomStyles();
      installSamplesStyles();
      const { game, admin } = samplesPage();
      dom.style.background = "none"; // the canvas under the page draws the ground
      back.type = "button";
      back.setAttribute("aria-label", tk("page.back"));
      // into the game when there is one to play, else back to the chat; nowhere to go in a browser without a session
      back.hidden = !game && !inClient() && !session();
      back.addEventListener("pointerdown", () => haptic("press"));
      back.addEventListener("click", () => (game ? toGame() : toChat()));
      const top = el("header", "dm-top");
      top.append(back, el("h1", "dm-vh", tk("samples.title")), rib, el("span", "dm-slot"));
      col.append(top, hint, addBox, list);
      dom.append(col);
      draw();
      ui().append(dom);
      if (admin) void owner();
    },
    enter() {
      pageHead(rib, back, tk("samples.title"));
    },
    leave() {},
  };
}
