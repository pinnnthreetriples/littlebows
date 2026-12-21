// The previews («Пробники»): what the server gives the page (GET /api/samples). The page is opened from the bot at
// /next/?p=samples, works while the game itself is closed, and asks nothing of the game's state. The files' addresses are
// signed for this player and live 3 hours, so an older list is asked again before a video is opened.
import { call, DEMO, dev } from "./api";
import { t } from "./i18n";

export interface Sample {
  id: number;
  title: string;
  description: string;
  video: string;
  cover: string | null;
  /** only an admin gets the hidden ones */
  visible?: boolean;
}
export interface SamplesAnswer {
  samples: Sample[];
  /** «Купить видео»: the bot's link to the regular videos ("": the bot did not say) */
  buy_url?: string;
  lang?: string;
  admin?: boolean;
  /** there is a game to go back to */
  game?: boolean;
}

const params = new URLSearchParams(location.search);
/** The list of the previews is the owner's editor only (the bot's «Открыть в редакторе», `&edit=`): a player's «🎞 Пробники»
 *  (`?p=samples`, the old buttons in the chats too) opens the game with «ВИДЕО БЕСПЛАТНО» (services/game.ts `wantsFreeVideo`). */
export const isSamplesPage = (): boolean => params.get("p") === "samples" && params.has("edit");
/** The sample whose editor opens at once (the bot's «Открыть в редакторе»); 0: none. */
export const askedSample = (): number => Number(params.get("edit")) || 0;

const STALE_MS = 3600_000;
let now: Required<SamplesAnswer> = { samples: [], buy_url: "", lang: "", admin: false, game: false };
let at = 0;

export const samplesPage = (): Required<SamplesAnswer> => now;
/** Takes an answer: the page's own, or an owner's change (it answers with the list alone). */
export function takeSamples(a: SamplesAnswer): void {
  now = { ...now, ...a };
  at = Date.now();
}
export async function loadSamples(): Promise<void> {
  takeSamples(DEMO ? demo() : await call<SamplesAnswer>("/api/samples"));
}
/** The sample with a live address: the list is asked again when it is old. */
export async function freshSample(s: Sample): Promise<Sample> {
  if (Date.now() - at <= STALE_MS) return s;
  await loadSamples();
  return now.samples.find((x) => x.id === s.id) ?? s;
}

const demo = (): SamplesAnswer => ({
  samples: dev("none") !== null ? [] : [1, 2, 3].map((id) => ({
    id, title: `${t("deck.video", { n: id })}`, description: id === 2 ? "" : t("samples.hint"), video: "", cover: id === 3 ? null : "./assets/home/bg_far.jpg.webp", visible: id !== 3,
  })),
  buy_url: "", admin: dev("owner") !== null, game: true,
});
