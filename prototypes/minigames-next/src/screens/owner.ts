// Everything only the owner has: the editor, with its texts. One module, so the build makes one
// file of it, and only an admin is given that file (services/owner.ts).
import { ru } from "../i18n/owner/ru";
import { addTexts } from "../services/i18n";

addTexts(ru);
export { openEditor } from "./editor";
