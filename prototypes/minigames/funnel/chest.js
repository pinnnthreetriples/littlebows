// The chest page (chest.html): the page is set up in chest/page.js; then either the opening scene unfolds into the spread of
// cards, or the stage screen is shown (under the drop scene with ?st=drop, under the "why" sheet with ?sheet=why).
import { Q } from "./kit.js";
import { OPEN, whySheet } from "./chest/page.js";
import { stage } from "./chest/stage.js";
import { drop } from "./chest/drop.js";
import { opening } from "./chest/opening.js";

if (OPEN) opening();
else {
  const hero = stage();
  if (Q.get("sheet") === "why") whySheet.show();
  if (Q.get("st") === "drop") drop(hero);
}
