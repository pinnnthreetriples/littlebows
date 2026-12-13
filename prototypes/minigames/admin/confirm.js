// The editor's one question: a sheet with a title, a line of words and two lamp buttons (the safe one first, the one that does it second,
// violet). Leaving with unsaved changes, removing a prize and removing a sector that holds stars all ask through it.
// ask({ title, no, yes }) -> { show(text, onYes) }: the words and what «yes» does are given when it is shown.
// The sheet is made when the first question is asked, not when the screen is built: its ribbon, buttons and panel are pictures nobody needs yet.
import { $, $$, sheet, closeSheet, lamp } from "../funnel/kit.js";

export function ask({ title, no, yes }) {
  let el = null,
    onYes = null;
  const make = () => {
    const s = sheet({ title, html: `<p class="sub" data-in></p><button class="cta" data-in></button><button class="cta" data-in></button>` }),
      [stay, go] = $$(".cta", s);
    lamp(stay, no, { size: 20 });
    lamp(go, yes, { size: 20, violet: true });
    stay.onclick = closeSheet;
    go.onclick = () => {
      closeSheet();
      onYes?.();
    };
    return s;
  };
  return {
    show(text, then) {
      el ??= make();
      $(".sub", el).textContent = text;
      onYes = then;
      el.show();
    },
  };
}
