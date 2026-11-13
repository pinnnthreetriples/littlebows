// The wheel's sectors for a play. The server's answer names the prize actually won, as it is now;
// when the owner changed the wheel while it was open (the prize renamed, or a new one), the
// sectors are redrawn with the won prize, so the wheel never lands on something else.
// null: the sectors on screen already show it.
export function wonSectors(prizes, res) {
  if (res.prize_id == null) return null;
  const won = { id: res.prize_id, name: res.product_name, price_cents: res.price_cents, rarity: res.rarity };
  const at = prizes.findIndex(p => p.id === won.id);
  if (at < 0) return [...prizes, won];
  if (prizes[at].name === won.name) return null;
  return prizes.map((p, i) => (i === at ? { ...p, ...won } : p));
}
