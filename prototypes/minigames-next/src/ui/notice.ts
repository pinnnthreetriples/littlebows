// Short messages over any screen (`showNotice`, ui/noticeShow.ts). The plate is a piece of its own: the start does not download it, the
// home fetches it once it rests (screens/atRest.ts), so it is there when the connection goes.
import { sfx } from "../core/sound";
import { ApiError, isRetryable, wording } from "../services/api";
import type { NoticeKind } from "./pixi/plateLine";

/** `avoid`: a box on the screen (the tapped tile) it stands off */
export function notice(kind: NoticeKind, text: string, avoid?: { y: number; height: number }): void {
  void import("./noticeShow").then((m) => m.showNotice(kind, text, avoid), (e) => console.warn(e));
}

/** What went wrong, in the server's own words or as «no connection». */
export function noticeError(e: unknown): void {
  sfx("deny");
  notice(e instanceof ApiError && e.said && !isRetryable(e) ? "alert" : "net", wording(e));
}
