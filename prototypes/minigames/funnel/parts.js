import { $, backdrop, topbar, rig, ribbon, lamp, small, qmark, bar, put } from "./kit.js";
const app = $("#app");
backdrop(app);
const top = topbar(app, { stars: 15, tries: 2, burn: 72 * 3600 - 48 });
const g = document.createElement("div");
g.className = "grid";
app.appendChild(g);
for (const k of ["tk", "tk3", "stk", "emp", "chest", "s2", "s10", "s50", "s100", "vid", "lock"]) {
  const c = document.createElement("div");
  c.className = "cell";
  c.append(rig(k, 96));
  c.insertAdjacentHTML("beforeend", `<small>${k}</small>`);
  g.appendChild(c);
}
const c = document.createElement("div");
c.className = "cell";
c.append(rig("chest", 96, "open"));
c.insertAdjacentHTML("beforeend", "<small>chest open</small>");
g.appendChild(c);
const r = document.createElement("div");
r.className = "row";
app.appendChild(r);
r.append(small("ПОЛУЧИТЬ ВИДЕО"), small("ПРОДАТЬ", { kind: "cap" }), qmark());
app.append(bar({ p: 0.3, tn: "gold", ticks: 4 }));
const b = document.createElement("button");
app.appendChild(b);
lamp(b, "КРУТИТЬ", { idle: true });
b.onclick = () => top.addStars(15, b);
