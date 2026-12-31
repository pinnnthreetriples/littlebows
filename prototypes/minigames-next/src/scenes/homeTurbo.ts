// THE TURBO'S SHOW and the «tap here» hint of the wheel's game: made after the start, while the home rests, or by the first press.
import { Container } from "pixi.js";
import { runAhead, type Step } from "../core/ahead";
import { acquire } from "../core/assets";
import { nextFrame } from "../core/loop";
import { TapHint } from "../games/wheel/play";
import type { TurboFx } from "../games/wheel/turbo";
import { fetchTurbo, turboPiece } from "../games/wheel/turboPiece";
import type { WheelView } from "../games/wheel/view";
import { ApiError } from "../services/api";
import type { HomeFit } from "./homeFit";

const TURBO_WAIT_MS = 10_000; // not-look: as long as a request to the server may take (services/api.ts)
const SLICE_MS = 6; // not-look: ms budget per frame when spreading turbo build across frames

export class HomeTurbo {
  /** the turbo's show and the «tap here» hint. Nothing of them is seen before the first spin, so the start does not make them (0.15 s of
   *  it on a slow phone): the home does when it rests, or the way into the game, if the player is quicker (`readyGame`), or the first
   *  press, if he is quicker than the turbo itself too (`turboReady`) */
  turboMade: TurboFx | null = null;
  /** the turbo's pictures and code came (or did not). The first press needs them, so what the home fetches for later waits behind them:
   *  side by side on a slow net they came after 15 s instead of 5, and the first play with them (2026-12-23) */
  turboCame = Promise.resolve();
  /** only once they came: `readyGame` and `spin` (behind `turboReady`) are the ones that make it */
  get turbo(): TurboFx {
    return this.turboMade ?? this.makeTurbo();
  }
  tapMade: TapHint | null = null;
  get tapHint(): TapHint {
    return this.tapMade ?? this.makeTapHint();
  }
  /** the turbo button over all of the turbo's light and particles: its word reads in every frame (owner 2026-12-15) */
  turboTop = new Container({ label: "turboTop" });

  /** `fit`: where «ЖМИ!» and its hint stand in the window now */
  constructor(private wheel: WheelView, private root: Container, private burst: Container, private gameUI: Container, private fit: () => Pick<HomeFit, "meter" | "hint">) {}

  private makeTurbo(): TurboFx {
    const { TurboFx, wireTurbo } = turboPiece()!;
    const T = (this.turboMade = new TurboFx());
    // its hot light rides on the glass, under the rim: over the stand (0) and the turning disc (1)
    this.wheel.root.addChildAt(T.streaks, 2);
    // its salute: the sun of rays and the fireworks behind the wheel; the wheel springs at its hit and when it cools
    this.root.addChildAt(T.back, this.root.getChildIndex(this.burst) + 1);
    this.root.addChildAt(T.edges, this.root.getChildIndex(this.gameUI));
    this.root.addChildAt(T.screen, this.root.getChildIndex(this.gameUI) + 1);
    this.turboTop.addChild(T.meter);
    wireTurbo(T, this.wheel);
    this.placeTurbo();
    return T;
  }
  private makeTapHint(): TapHint {
    const h = (this.tapMade = new TapHint());
    this.gameUI.addChild(h);
    this.placeTapHint();
    return h;
  }
  placeTapHint(): void {
    this.tapMade?.place(this.fit().hint);
  }
  placeTurbo(): void {
    const { x, y, k } = this.fit().meter, m = this.turboMade?.meter;
    m?.position.set(x, y);
    m?.scale.set(k);
  }
  private spreading: Promise<void> | null = null;
  /** what the first spin shows, made now if it is not yet (the turbo is in: `turboPiece`); `ahead`: a piece a step */
  readyGame(ahead?: Step[]): Promise<void> {
    if (this.turboMade && this.tapMade) return Promise.resolve();
    const steps: Step[] = [...turboPiece()!.turboAhead(), () => void this.tapHint, () => void this.turbo];
    if (ahead) {
      ahead.push(...steps);
      return Promise.resolve();
    }
    return (this.spreading ??= (async () => {
      while (!runAhead(steps, SLICE_MS)) await nextFrame();
    })().finally(() => {
      this.spreading = null;
    }));
  }

  /** The first press of a player quicker than the turbo's pictures and code waits for them here, before the play is asked for: the wheel
   *  stands (a thrown one turns on) as it does while the server answers, nothing has begun to move, and what does not come costs no try. */
  async turboReady(): Promise<void> {
    if (this.turboMade) return;
    await Promise.race([fetchTurbo(acquire("turbo", "home")), new Promise((_, no) => setTimeout(() => no(new ApiError("network", "network")), TURBO_WAIT_MS))]);
    await this.readyGame();
  }
}
