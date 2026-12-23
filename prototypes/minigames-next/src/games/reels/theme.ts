// Which drums stand in the theatre: the owner's choice, in the demo any (`?reelsTheme=velvet`).
import { fieldLook, fieldThemes, type FieldTheme, type ThemeName } from "../../design/parts/reelsField";
import { dev } from "../../services/api";

const asked = dev("reelsTheme");
export const theme: FieldTheme = fieldThemes[asked !== null && asked in fieldThemes ? (asked as ThemeName) : fieldLook.theme];
