// The server of the owner's «ПРЕВЬЮ» for tests/bot: what src/shop_bot/webapp/admin_peeks.py answers. A video is `preparing` for the
// first `slow` answers, a piece is `cutting` for as many. The video itself never comes: what is asked for matters here.
import { expect, type Page } from "@playwright/test";
import { openEditor, shows } from "./owner";
import { json, settle, tapText } from "./tg";

interface Item { id: number; state: string; manual: boolean; clips: { start: number; end: number }[]; blur: number; frames: number }
export interface PeekServer { items: Item[]; posts: { path: string; body: Record<string, unknown> }[]; failCut: string }

export async function peekServer(page: Page, slow = 2): Promise<PeekServer> {
  const auto = (id: number): Item => ({ id, state: "ready", manual: false, clips: [], blur: 3, frames: 24 });
  const me: PeekServer = { items: [auto(3), auto(2), auto(1)], posts: [], failCut: "" };
  const waits = new Map<number, number>();
  let cutting = 0, cutError = "";
  const counts = () => ({ total: 3, manual: me.items.filter((x) => x.manual).length, auto: me.items.filter((x) => x.state === "ready" && !x.manual).length, missing: 0, off: me.items.filter((x) => x.state === "off").length });
  const limits = { max_clips: 6, min_clip: 0.2, min_total: 0.5, max_total: 12, blur_min: 3, blur_max: 8, blur_default: 3, fps: 10 };
  await page.route("**/media/peek-src/**", () => undefined);
  await page.route("**/api/admin/peeks**", (r) => json(r, { filter: "all", ids: me.items.map((x) => x.id), counts: counts(), limits }));
  await page.route("**/api/admin/peeks/**", (r) => {
    const [id, what] = new URL(r.request().url()).pathname.split("/").slice(4), it = me.items.find((x) => x.id === Number(id))!;
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON() as Record<string, unknown>;
      me.posts.push({ path: `${id}/${what}`, body });
      cutError = me.failCut;
      if (body.action === "off") Object.assign(it, { state: "off", manual: false, clips: [] });
      else {
        cutting = slow;
        if (!cutError) Object.assign(it, what === "cut" ? { state: "ready", manual: true, clips: body.clips, blur: body.blur, frames: 30 } : auto(it.id));
      }
      return json(r, { cutting: cutting > 0 });
    }
    const left = waits.get(it.id) ?? slow, preparing = left > 0, busy = cutting > 0;
    waits.set(it.id, left - 1);
    if (busy) cutting--;
    return json(r, {
      ...it, role: "regular", size: 1000, duration: preparing ? null : 40, video_url: preparing ? null : `/media/peek-src/s/${it.id}/video.mp4`, strip_url: null, peek_url: null,
      error: "", preparing, cutting: busy, cut_error: busy ? "" : cutError, counts: counts(),
    });
  });
  return me;
}

/** from the home into the video editor; `before` runs just before the tap that opens it */
export async function openStudio(page: Page, before?: () => Promise<void>): Promise<void> {
  await openEditor(page);
  await tapText(page, /^ПРЕВЬЮ$/);
  await expect.poll(() => shows(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/), { timeout: 15_000 }).toBe(true);
  await settle(page);
  await before?.();
  await tapText(page, /^ОТКРЫТЬ ВИДЕОРЕДАКТОР$/);
}
