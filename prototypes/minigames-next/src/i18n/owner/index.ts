// All the owner's dictionaries at once: they travel inside the owner's file, where a second request could not be signed.
import type { Lang } from "../../services/i18n";
import { ru } from "./ru";
import en from "./en";
import uk from "./uk";
import de from "./de";
import es from "./es";
import fr from "./fr";
import it from "./it";
import nl from "./nl";
import pl from "./pl";
import pt from "./pt";
import tr from "./tr";
import ar from "./ar";

export const owner: Record<Lang, Record<string, string>> = { ru, en, uk, de, es, fr, it, nl, pl, pt, tr, ar };
