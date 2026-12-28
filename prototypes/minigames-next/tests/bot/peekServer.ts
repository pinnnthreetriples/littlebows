// The server of the owner's «ПРЕВЬЮ» for tests/bot: what src/shop_bot/webapp/admin_peeks.py answers. A video is `preparing` for the
// first `slow` answers, a piece is `cutting` for as many. The video itself never comes: what is asked for matters here.
import { expect, type Page } from "@playwright/test";
import { openEditor, shows } from "./owner";
import { json, settle, tapText } from "./tg";

interface Item { id: number; state: string; manual: boolean; clips: { start: number; end: number }[]; blur: number; frames: number; can_delete?: boolean }
export interface PeekServer { items: Item[]; posts: { path: string; body: Record<string, unknown> }[]; deletes: number[]; failCut: string; failDelete: string }

export interface DeleterMockOptions {
  mainAdmin?: boolean;
  apiReady?: boolean;
  source?: "db" | "env" | "none";
  needs2fa?: boolean;
  channelOk?: boolean;
  channelCode?: "ok" | "no_channel" | "not_in_channel" | "no_rights" | "bad_session" | "error";
  channelMessage?: string;
  pending?: { step: "code" | "password"; phone_mask: string; expires_in: number } | null;
  account?: { tg_user_id: number; username: string; name: string; phone_mask: string; connected_at: string; last_error: string } | null;
  failStart?: string;
  failVerify?: string;
  failPassword?: string;
  verify502AfterConnect?: boolean;
}

export interface DeleterMock {
  state: {
    mainAdmin: boolean;
    apiReady: boolean;
    source: "db" | "env" | "none";
    needs2fa: boolean;
    channelOk: boolean;
    channelCode: "ok" | "no_channel" | "not_in_channel" | "no_rights" | "bad_session" | "error";
    channelMessage: string;
    pending: { step: "code" | "password"; phone_mask: string; expires_in: number } | null;
    account: { tg_user_id: number; username: string; name: string; phone_mask: string; connected_at: string; last_error: string } | null;
    failStart: string;
    failVerify: string;
    failPassword: string;
    verify502AfterConnect: boolean;
  };
  calls: { method: string; path: string; body: Record<string, unknown> }[];
}

export async function deleterServer(page: Page, opts: DeleterMockOptions = {}): Promise<DeleterMock> {
  const me: DeleterMock = {
    state: {
      mainAdmin: opts.mainAdmin ?? true,
      apiReady: opts.apiReady ?? true,
      source: opts.source ?? "none",
      needs2fa: opts.needs2fa ?? true,
      channelOk: opts.channelOk ?? true,
      channelCode: opts.channelCode ?? ((opts.channelOk ?? true) ? "ok" : "no_rights"),
      channelMessage: opts.channelMessage ?? "",
      pending: opts.pending ?? null,
      account: opts.account ?? null,
      failStart: opts.failStart ?? "",
      failVerify: opts.failVerify ?? "",
      failPassword: opts.failPassword ?? "",
      verify502AfterConnect: opts.verify502AfterConnect ?? false,
    },
    calls: [],
  };
  const channelStatus = () =>
    me.state.source === "none"
      ? null
      : { ok: me.state.channelOk, code: me.state.channelCode, message: me.state.channelMessage };
  const makeAccount = (phoneMask: string) => ({
    tg_user_id: 123456789,
    username: "tech_acc",
    name: "Tech Account",
    phone_mask: phoneMask,
    connected_at: "2026-12-28T01:00:00Z",
    last_error: "",
  });
  const fail = (r: Parameters<Parameters<Page["route"]>[1]>[0], message: string) =>
    r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "notice", message }) });

  await page.route("**/api/admin/deleter**", (r) => {
    const method = r.request().method();
    const path = new URL(r.request().url()).pathname;
    const body = (r.request().postDataJSON() ?? {}) as Record<string, unknown>;
    me.calls.push({ method, path, body });

    if (!me.state.mainAdmin) {
      return json(r, { main_admin: false });
    }
    if (method === "GET" && path.endsWith("/api/admin/deleter")) {
      return json(r, {
        main_admin: true,
        api_ready: me.state.apiReady,
        source: me.state.source,
        account: me.state.account,
        pending: me.state.pending,
        channel_status: channelStatus(),
      });
    }
    if (method === "POST" && path.endsWith("/start")) {
      if (me.state.failStart) return fail(r, me.state.failStart);
      const phone = String(body.phone ?? "");
      const digits = phone.replace(/\D/g, "");
      const mask = `+${digits.slice(0, 1) || "7"} •••• ${digits.slice(-4) || "4567"}`;
      me.state.pending = { step: "code", phone_mask: mask, expires_in: 300 };
      return json(r, me.state.pending);
    }
    if (method === "POST" && path.endsWith("/verify")) {
      if (me.state.failVerify) return fail(r, me.state.failVerify);
      const mask = me.state.pending?.phone_mask ?? "+7 •••• 4567";
      if (me.state.verify502AfterConnect) {
        me.state.account = makeAccount(mask);
        me.state.source = "db";
        me.state.pending = null;
        return r.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" });
      }
      if (me.state.needs2fa) {
        me.state.pending = { step: "password", phone_mask: mask, expires_in: 240 };
        return json(r, { connected: false, ...me.state.pending });
      }
      me.state.account = makeAccount(mask);
      me.state.source = "db";
      me.state.pending = null;
      return json(r, { connected: true, account: me.state.account, channel_status: channelStatus() });
    }
    if (method === "POST" && path.endsWith("/password")) {
      if (me.state.failPassword) return fail(r, me.state.failPassword);
      const mask = me.state.pending?.phone_mask ?? "+7 •••• 4567";
      me.state.account = makeAccount(mask);
      me.state.source = "db";
      me.state.pending = null;
      return json(r, { connected: true, account: me.state.account, channel_status: channelStatus() });
    }
    if (method === "POST" && path.endsWith("/cancel")) {
      me.state.pending = null;
      return json(r, { ok: true });
    }
    if (method === "POST" && path.endsWith("/check")) {
      return json(r, { channel_status: channelStatus(), account: me.state.account, source: me.state.source });
    }
    if (method === "DELETE" && path.endsWith("/api/admin/deleter")) {
      me.state.account = null;
      me.state.source = "none";
      return json(r, { ok: true, source: "none" });
    }
    return fail(r, `not mocked: ${method} ${path}`);
  });
  return me;
}

export async function peekServer(page: Page, slow = 2, deleter?: DeleterMockOptions): Promise<PeekServer> {
  const auto = (id: number): Item => ({ id, state: "ready", manual: false, clips: [], blur: 3, frames: 24, can_delete: true });
  const me: PeekServer = { items: [auto(3), auto(2), auto(1)], posts: [], deletes: [], failCut: "", failDelete: "" };
  const waits = new Map<number, number>();
  let cutting = 0, cutError = "";
  const counts = () => ({ total: me.items.length, manual: me.items.filter((x) => x.manual).length, auto: me.items.filter((x) => x.state === "ready" && !x.manual).length, missing: 0, off: me.items.filter((x) => x.state === "off").length });
  const limits = { max_clips: 6, min_clip: 0.2, min_total: 0.5, max_total: 12, blur_min: 3, blur_max: 8, blur_default: 3, fps: 10 };
  await deleterServer(page, deleter);
  await page.route("**/media/peek-src/**", () => undefined);
  await page.route("**/api/admin/peeks**", (r) => json(r, { filter: "all", ids: me.items.map((x) => x.id), counts: counts(), limits }));
  await page.route("**/api/admin/peeks/**", (r) => {
    const [id, what] = new URL(r.request().url()).pathname.split("/").slice(4), numId = Number(id), it = me.items.find((x) => x.id === numId)!;
    if (r.request().method() === "DELETE") {
      if (me.failDelete) return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "notice", message: me.failDelete }) });
      me.deletes.push(numId);
      me.items = me.items.filter((x) => x.id !== numId);
      return json(r, { deleted: true, counts: counts() });
    }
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
