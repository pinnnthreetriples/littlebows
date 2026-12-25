// Whether the player has found the secret room: apart from the chest's code (open.ts, a piece of its own), since the home
// asks it on every door tap.
import { dev } from "../../services/api";
import { asNewcomer, getWallet, pretending } from "../../services/game";

/** the player has found the secret room (he had a key): the first-key scene then does not play again, the door's tap
 *  without a key shows what the room gives */
export function roomKnown(): boolean {
  // the owner as a made-up player: a newcomer finds the room with his first key
  if (pretending()) return !asNewcomer() || getWallet().keys > 0;
  // the demo's `&first`: the first key's scene plays every time
  if (dev("first") !== null) return false;
  try {
    return dev("secret") !== null || localStorage.getItem("lbRoom.found") === "1";
  } catch {
    return dev("secret") !== null;
  }
}
