// THE SHEET THE HOME OPENS BY ITSELF once it is free: the last day of the withdrawal window, or the one the bot asked for.
import gsap from "gsap";
import { withdrawLook } from "../design/parts/withdraw";
import { openFreeVideo } from "../screens/sheets";
import { freeVideoOpened, getWithdraw, streakGift, wantsFreeVideo, wantsWithdraw, withdrawOpened, withdrawSeen } from "../services/game";
import type { HomeNow } from "./homeNow";

export class HomeAsk {
  askCall: gsap.core.Tween | null = null;

  constructor(private now: HomeNow, private enterGame: () => Promise<void>) {}

  /** The window's days are over and its sheet was not shown yet: «21 ДЕНЬ ПРОШЁЛ» opens once the home is free (no tutorial,
   *  spin, win, deck, chests or other sheet); the server remembers it was shown, once a window. The bot's «Вывести»
   *  (?open=withdraw) opens the sheet the same way, in the state the window is in. */
  askWithdraw(): void {
    this.askCall?.kill();
    this.askCall = gsap.delayedCall(withdrawLook.ask.retry, () => {
      // the last day's sheet (once a window), or the sheet the bot's «Вывести» asked for
      const w = getWithdraw(), ask = w.ask && w.state === "ready";
      if (!this.now.here() || (!ask && !wantsWithdraw() && !wantsFreeVideo())) return;
      if (this.now.taken() || streakGift()) return this.askWithdraw();
      // the bot's «🎞 Пробники»: «ВИДЕО БЕСПЛАТНО», whose «КРУТИТЬ» goes to the wheel
      if (!ask && !wantsWithdraw()) {
        freeVideoOpened();
        void openFreeVideo().then(async (spin) => {
          if (spin) await this.enterGame();
        });
        return;
      }
      withdrawOpened();
      if (ask) withdrawSeen();
      void import("../screens/sheets/withdraw").then((m) => m.openWithdraw({ festive: ask }));
    });
  }
}
