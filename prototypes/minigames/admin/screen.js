// The editor's screen: the page's head (back, the ribbon), two tabs and the tab that is open; or, for a player who is not the owner,
// a plate that says so. Leaving with unsaved changes in the room asks once.
import { D, E } from "../ds/tokens.js";
import { gsap, $, $$, put, backdrop, ribbon, sheet, closeSheet, lamp, intro, rigHTML } from "../funnel/kit.js";
import { tabs } from "../ds/fields.js";
import { buildRoom } from "./room.js";
import { buildWheel } from "./wheel.js";

const BACK = `../shell/profile.html${location.search}`;

/** `data` is { room, editor } from the server, or null when the player is not the owner. */
export function start(data) {
  const app = $("#app");
  backdrop(app);
  app.insertAdjacentHTML(
    "beforeend",
    `<header class="top ed-top"><a class="bk" href="${BACK}" aria-label="Назад"></a><div class="ed-rib"></div></header>`,
  );
  $(".ed-rib", app).replaceChildren(ribbon("РЕДАКТОР", "", 0.74));
  if (!data) return plate(app);

  const parts = { wheel: buildWheel(data.editor.pool), room: buildRoom(data.room) };
  const open = (id) => {
    for (const [k, p] of Object.entries(parts)) p.el.hidden = k !== id;
    parts[id].show?.();
    intro(gsap.from(parts[id].el, { y: 14, opacity: 0, duration: D.medium3, ease: E.out }));
  };
  const strip = tabs({
    items: [
      { id: "wheel", text: "КОЛЕСО" },
      { id: "room", text: "КОМНАТА" },
    ],
    value: "wheel",
    onChange: open,
  });
  app.append(strip.el, parts.wheel.el, parts.room.el);
  parts.room.el.hidden = true;

  // leaving with unsaved changes asks once
  const ask = sheet({
    title: "ВЫЙТИ?",
    html: `<p class="sub" data-in>Изменения не сохранены. Выйти?</p><button class="cta" data-in></button><button class="cta" data-in></button>`,
  });
  const [stay, go] = $$(".cta", ask);
  lamp(stay, "ОСТАТЬСЯ", { size: 20 });
  lamp(go, "ВЫЙТИ", { size: 20, violet: true });
  stay.onclick = closeSheet;
  go.onclick = () => (location.href = BACK);
  $(".bk", app).addEventListener("click", (e) => {
    if (!parts.room.dirty()) return;
    e.preventDefault();
    ask.show();
  });

  intro(
    gsap
      .timeline()
      .from($$(".ed-top > *"), { y: -30, opacity: 0, duration: D.long1, stagger: 0.06, ease: E.pop })
      .from([strip.el, ...$$(".lrow", parts.wheel.el)], { y: 30, opacity: 0, duration: D.long2, stagger: 0.05, ease: E.pop }, 0.12),
  );
}

function plate(app) {
  app.insertAdjacentHTML(
    "beforeend",
    `<section class="pnl shadow ed-plate"><span class="ed-lock">${rigHTML("lock", 110)}</span><div class="ed-plate-t"></div>
<p class="sub">Этот раздел открывается только владельцу бота.</p></section>`,
  );
  put($(".ed-plate-t", app), "Только для владельца", "gold", 22, { fit: 270 });
  intro(gsap.from($(".ed-plate", app), { y: 30, opacity: 0, scale: 0.94, duration: D.long2, ease: E.pop }));
}
