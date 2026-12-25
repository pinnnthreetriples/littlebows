// What the owner's list of screens (screens/editor/screens.ts, a file no player gets) asks of the home and the secret room: each
// scene puts its own hooks here once it is built, so no public code knows the list, and the list knows nothing of a scene's inside.
import type { Prize } from "../design/catalog";
import type { Landing } from "../screens/sheets/streakGift";

/** A scene opened by the list says nothing by itself: no lesson, no window of its own (`enter`'s params). */
export interface Staged { staged?: boolean }

export interface HomeStage {
  /** nothing moves and nothing stands over it */
  free(): boolean;
  /** the wheel's game with the window of this prize, credited to the made-up player */
  win(p: Prize): Promise<void>;
  /** the chests or the cards of a prize already won */
  deck(p: Prize): Promise<void>;
  /** the wheel's game, waiting for a spin */
  play(): Promise<void>;
  /** the first-visit lesson */
  lesson(): Promise<void>;
  /** the second slide: the room's door */
  door(): Promise<void>;
  /** the page's end: the two gifts */
  gifts(): void;
  /** where the gifts of «ДНИ ПОДРЯД» land */
  land: Landing;
}
export interface RoomStage {
  free(): boolean;
  /** the window of the sector's prize */
  win(index: number): Promise<void>;
}
export const stage: { home: HomeStage | null; room: RoomStage | null } = { home: null, room: null };
