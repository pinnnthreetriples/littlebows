// The way to the owner's part of the page (screens/owner.ts: the editor, the previews' tools). It names settings players
// must not see, so the bot's build keeps it in a file of its own that only an admin is given: the server signs an address
// for him first (webapp/owner_js.py), and tools/owner-chunk.ts puts the key into the import below.
import { lostPiece } from "../ui/dom/down";
import { noticeError } from "../ui/notice";
import { call } from "./api";

export type Owner = typeof import("../screens/owner");

/** The owner's tools; null when they did not come (he is told why, or the page starts over). */
export async function ownerTools(): Promise<Owner | null> {
  try {
    if (import.meta.env.MODE === "bot") (globalThis as { lbOwnerKey?: string }).lbOwnerKey = (await call<{ key: string }>("/api/admin/module")).key;
  } catch (e) {
    noticeError(e);
    return null;
  }
  try {
    return await import("../screens/owner");
  } catch (e) {
    lostPiece(e);
    return null;
  }
}

/** Opens the editor; resolves when it is closed. */
export const openEditor = async (): Promise<void> => {
  const tools = await ownerTools();
  tools?.showCrown();
  await tools?.openEditor();
};
/** The owner's crown, when the game starts with his practice on. */
export const showCrown = async (): Promise<void> => (await ownerTools())?.showCrown();
