// Everything only the owner has: the editor and the tools of the previews, with their texts. One module, so the build makes one
// file of it, and only an admin is given that file (services/owner.ts).
import { ru } from "../i18n/owner/ru";
import { addTexts } from "../services/i18n";
import { openEditor } from "./editor";
import { wearCrown } from "./editor/crown";

addTexts(ru);
export { openEditor };
/** The crown at the screen's edge while the owner's practice is on; a tap brings the list of screens. */
export const showCrown = (): void => wearCrown(() => openEditor("screens"));
export { sampleTools } from "./editor/samples";
