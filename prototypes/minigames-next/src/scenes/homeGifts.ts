// THE GIFTS OF «ДНИ ПОДРЯД» on the home: when the window of a gift opens (after all of a play, or once the home is free) and where the
// gift lands. The window itself: screens/sheets/streakGift.ts.
import gsap from "gsap";
import { Container, type Point } from "pixi.js";
import { backSpot } from "../core/telegram";
import { homeLook as H } from "../design/parts/home";
import { ease, time } from "../design/tokens";
import { openGift } from "../screens/sheets";
import { demoGift, streakCoupon, streakGift, streakLanded, takeStreakGift } from "../services/game";
import type { WalletRow } from "../ui/pixi/walletRow";
import type { HomeNow } from "./homeNow";
import type { HomeRoom } from "./homeRoom";
import type { OfferPlate } from "./offerPlate";

/** What the gifts use of the home: the places they land on. */
export interface GiftHost {
  now: HomeNow;
  wallet: WalletRow;
  /** the wheel's game has its own wallet, and the way home for what is not on its screen (null: Telegram's own Back is that way) */
  gameWallet: WalletRow;
  gameBack: Container | null;
  room: HomeRoom;
  offer: OfferPlate;
  syncOffer(): void;
}

export class HomeGifts {
  constructor(private host: GiftHost) {}

  /** Where each lands: a try and stars in their counters, a key on the room's tab, a coupon on the discount's plate (it takes its
   *  place unseen while the gift flies, and shows when it is there). In the wheel's game the tab and the plate are not on the screen:
   *  the way home is, and they wait there. */
  private giftMark(kind: string): Container {
    const away = this.host.now.mode !== "home", row = away ? this.host.gameWallet : this.host.wallet;
    if (kind === "try") return row.tries.mark;
    if (kind === "stars") return row.stars.mark;
    if (away) return this.host.gameBack ?? this.tgBack();
    return kind === "key" ? this.host.room.edgeTab.mark : this.host.offer.mark;
  }
  /** the place of Telegram's Back: what flies to it leaves the game's screen under it */
  private readonly spot = new Container({ label: "tgBack" });
  private tgBack(): Container {
    this.spot.position.copyFrom(backSpot());
    return this.spot;
  }
  readonly gifts = {
    at: (g: { kind: string; n: number }): Point => {
      if (g.kind === "coupon" && this.host.now.mode === "home") {
        streakCoupon();
        demoGift(g.kind, g.n);
        this.host.syncOffer();
        this.host.offer.alpha = 0;
      }
      return this.giftMark(g.kind).getGlobalPosition();
    },
    landed: (g: { kind: string; n: number }): void => {
      streakLanded();
      if (g.kind !== "coupon" || this.host.offer.alpha) demoGift(g.kind, g.n);
      this.host.offer.alpha = 1;
      const place = this.giftMark(g.kind), k = place.scale.x;
      gsap.fromTo(place.scale, { x: k * H.bump.from, y: k * H.bump.from }, { x: k, y: k, duration: time.xlong1, ease: ease.spring });
    },
  };
  /** The gift that came with the last play: its window, once all of the play is over. */
  async showGift(): Promise<void> {
    const g = takeStreakGift();
    if (!g) return;
    this.host.now.busy = true;
    try {
      await openGift(g, this.gifts);
    } catch (e) {
      // its window could not open: the gift is the player's all the same
      console.error(e);
      streakLanded();
    } finally {
      this.host.now.busy = false;
    }
  }
  giftCall: gsap.core.Tween | null = null;
  giftMade = false;
  /** a gift of another game («Сапёр») is shown here, once the home is free */
  askGift(tries = 0): void {
    this.giftCall?.kill();
    this.giftCall = gsap.delayedCall(H.ask.retry, () => {
      if (!this.host.now.here() || !streakGift()) return;
      // its window is made first, or for so many looks at most
      if (this.host.now.taken() || (!this.giftMade && tries < H.ask.giftLooks)) return this.askGift(tries + 1);
      void this.showGift();
    });
  }
}
