// The turbo comes after the start, in two parts asked for side by side: its code (this import: a piece of its own, a few KiB) and its
// pictures (the bundle "turbo"). It is ready when both are in. The start takes only types from ./turbo (tests/unit/turbo-chunk.test.ts).
import { fetchAhead, isLoaded } from "../../core/assets";

type Piece = typeof import("./turbo");
let piece: Piece | null = null;
/** The turbo's code once it can be used: its pictures are in too. Null until then. */
export const turboPiece = (): Piece | null => (isLoaded("turbo") ? piece : null);

/** Brings both; rejects when one of them did not come. Asked again, it goes on waiting for what is still on its way. Code that failed
 *  starts the page over, as every lost piece does (vite:preloadError, main.ts). */
export async function fetchTurbo(pictures = fetchAhead("turbo")): Promise<void> {
  await Promise.all([pictures, import("./turbo").then((m) => void (piece = m))]);
}
