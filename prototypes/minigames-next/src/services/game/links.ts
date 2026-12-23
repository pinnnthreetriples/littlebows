// The bot's links into the game: what the address asks the home to open, each once a page.

/** The bot's «Вывести» (its profile, the message of the last day) opens the game at the withdrawal: `?open=withdraw`
 *  asks the home for the sheet, once a page. */
let withdrawLink = typeof location !== "undefined" && new URLSearchParams(location.search).get("open") === "withdraw";
export const wantsWithdraw = (): boolean => withdrawLink;
export function withdrawOpened(): void {
  withdrawLink = false;
}
/** The bot's «🎞 Пробники» opens the game with «ВИДЕО БЕСПЛАТНО»: `?open=video` (or the old buttons' `?p=samples`, not the
 *  owner's editor with `&edit=`) asks the home for the sheet, once a page. */
const linkParams = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
let videoLink = linkParams.get("open") === "video" || (linkParams.get("p") === "samples" && !linkParams.has("edit"));
export const wantsFreeVideo = (): boolean => videoLink;
export function freeVideoOpened(): void {
  videoLink = false;
}
