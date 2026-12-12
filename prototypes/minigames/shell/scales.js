// The two scales below the games: the super prize and the credit towards full access. Both count the
// player's own stars; the drawn 20 and 240 stay only in the demo (stars === null).
const $ = (q) => document.querySelector(q);
const tn = (size) => ({ tone: { size, sw: Math.max(2.2, size * 0.1 + 1.4), depth: Math.max(1.5, Math.round(size * 0.1)) } });
const SUPER = 200,
  FULL = 900;

export function scales(put, stars) {
  if (!$("#mSuperT").firstChild) {
    put($("#mSuperT"), "СУПЕР-ПРИЗ", "gold", tn(16));
    put($("#mFullT"), "ПОЛНЫЙ ДОСТУП", "gold", tn(14));
    put($("#mFullV"), String(FULL), "gold", tn(15));
  }
  const a = Math.min(SUPER, stars ?? 20),
    f = Math.min(FULL, stars ?? 240);
  put($("#mSuperV"), `${a}/${SUPER}`, "gold", tn(15));
  put($("#mFullA"), String(f), "btnGreen", tn(13));
  put($("#mFullB"), String(FULL - f), "gold", tn(13));
  $("#mSuper .bar").style.setProperty("--p", a / SUPER);
  $("#mFull .bar").style.setProperty("--p", f / FULL);
  $("#mSuperF").textContent = `накоплено ${a} из ${SUPER}`;
  $("#mSuperL").textContent = a < SUPER ? `до розыгрыша ${SUPER - a}` : "звёзды собраны";
}
