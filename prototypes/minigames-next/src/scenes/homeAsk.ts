// THE SHEET THE HOME OPENS BY ITSELF once it is free: the one the bot asked for (?open=withdraw or ?open=video).
import gsap from "gsap";
import { homeLook } from "../design/parts/home";
import { openFreeVideo } from "../screens/sheets";
import { freeVideoOpened, streakGift, wantsFreeVideo, wantsWithdraw, withdrawOpened } from "../services/game";
import type { HomeNow } from "./homeNow";

export class HomeAsk {
  askCall: gsap.core.Tween | null = null;

  constructor(private now: HomeNow, private enterGame: () => Promise<void>) {}

  /** The bot's «Вывести» (?open=withdraw) or «🎞 Пробники» (?open=video) opens its sheet once the home is free (no tutorial,
   *  spin, win, deck, chests or other sheet). */
  askWithdraw(): void {
    this.askCall?.kill();
    this.askCall = gsap.delayedCall(homeLook.ask.retry, () => {
      if (!this.now.here() || (!wantsWithdraw() && !wantsFreeVideo())) return;
      if (this.now.taken() || streakGift()) return this.askWithdraw();
      // the bot's «🎞 Пробники»: «ВИДЕО БЕСПЛАТНО», whose «КРУТИТЬ» goes to the wheel
      if (!wantsWithdraw()) {
        freeVideoOpened();
        void openFreeVideo().then(async (spin) => {
          if (spin) await this.enterGame();
        });
        return;
      }
      withdrawOpened();
      void import("../screens/sheets/withdraw").then((m) => m.openWithdraw());
    });
  }
}
