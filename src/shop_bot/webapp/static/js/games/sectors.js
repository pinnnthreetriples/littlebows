// The wheel's sectors for a play. `prizes` are the ones the wheel has drawn (not the page's state,
// which a refresh may have changed meanwhile). The server's answer names the prize actually won, as
// it is now; when the owner changed the wheel while it was open (the prize renamed, or a new one),
// the sectors are redrawn with the won prize, so the wheel never lands on something else.
// null: the sectors on screen already show it.
export function wonSectors(prizes, res) {
  if (res.prize_id == null) return null;
  const won = { id: res.prize_id, name: res.product_name, price_cents: res.price_cents, rarity: res.rarity };
  const at = prizes.findIndex(p => p.id === won.id);
  if (at < 0) return [...prizes, won];
  if (prizes[at].name === won.name) return null;
  return prizes.map((p, i) => (i === at ? { ...p, ...won } : p));
}

// The sectors on screen show these prizes: the same ids with the same names, in the same order.
function sameSectors(drawn, prizes) {
  return drawn.length === prizes.length && drawn.every((p, i) => p.id === prizes[i].id && p.name === prizes[i].name);
}

// What a wheel has drawn, kept apart from the page's state. Each call answers the prizes to paint
// the sectors with, or null when the sectors on screen stay.
export function drawnSectors(prizes) {
  let drawn = prizes;
  const keep = next => { if (next) drawn = next; return next; };
  return {
    tier: next => keep(next), // another tier: always painted
    state: next => keep(sameSectors(drawn, next) ? null : next), // the state was loaded again
    play: res => keep(wonSectors(drawn, res)), // before the spin: the won prize as it is now
  };
}
