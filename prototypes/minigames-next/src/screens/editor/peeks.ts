// The tab «ПРЕВЬЮ» in the owner's editor: shows summary counts of archive video previews,
// launches the full-screen DOM video preview studio (peekStudio.ts), and for the main admin
// shows the Telegram deleter account status and controls.
import { editorLook } from "../../design/parts/editor";
import {
  admin, DELETER_PATH, PEEKS_PATH, wording,
  type DeleterChannelCode, type DeleterChannelStatus, type DeleterCheckAnswer, type DeleterDisconnectAnswer, type DeleterState,
  type PeekCounts, type PeekFilter, type PeeksList,
} from "../../services/admin";
import { num } from "../../services/i18n";
import { notice } from "../../ui/notice";
import { ask } from "./confirm";
import { formatLeft, openDeleterAuth } from "./deleterAuth";
import { centred, errorBlock, infoRow, noteBlock, textButton, tk } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";
import { openPeekStudio } from "./peekStudio";

const E = editorLook.px;

const CHANNEL_LABELS: Record<DeleterChannelCode, string> = {
  ok: "editor.dlChannelOk",
  no_channel: "editor.dlChannelNoChannel",
  not_in_channel: "editor.dlChannelNotIn",
  no_rights: "editor.dlChannelNoRights",
  bad_session: "editor.dlChannelBadSession",
  error: "editor.dlChannelError",
};

function channelText(cs: DeleterChannelStatus): string {
  return tk(CHANNEL_LABELS[cs.code] ?? "editor.dlChannelError");
}

export function buildPeeks(width: number, host: Host): Tab {
  let counts: PeekCounts | null = null;
  let err: string | null = null;
  let deleter: DeleterState | null = null;
  let deleterLoadedAt = 0;
  let deleterErr: string | null = null;
  let deleterBusy = false;
  let loadSeq = 0;
  const page = new Page(width, host, draw);

  const pendingLeft = (expiresIn: number): number =>
    Math.max(0, Math.round(expiresIn - (Date.now() - deleterLoadedAt) / 1000));

  async function load(): Promise<void> {
    const seq = ++loadSeq;
    err = null;
    deleterErr = null;
    page.render();
    const [peeksRes, deleterRes] = await Promise.allSettled([
      admin<PeeksList>("GET", `${PEEKS_PATH}?filter=all`),
      admin<DeleterState>("GET", DELETER_PATH),
    ]);
    if (seq !== loadSeq) return;
    if (peeksRes.status === "fulfilled") counts = peeksRes.value.counts;
    else err = wording(peeksRes.reason);
    if (deleterRes.status === "fulfilled") {
      deleter = deleterRes.value;
      deleterLoadedAt = Date.now();
    } else if (deleter?.main_admin === true) {
      deleterErr = wording(deleterRes.reason);
    }
    page.render();
  }

  const launch = (filter: PeekFilter): void =>
    openPeekStudio(filter, (next) => {
      counts = next;
      page.render();
    });

  async function checkRights(): Promise<void> {
    if (!deleter || deleterBusy) return;
    deleterErr = null;
    deleterBusy = true;
    page.render();
    try {
      const res = await admin<DeleterCheckAnswer>("POST", `${DELETER_PATH}/check`, {});
      deleter = { ...deleter, channel_status: res.channel_status, account: res.account, source: res.source };
      const ok = res.channel_status?.ok === true;
      notice(ok ? "done" : "alert", ok ? tk("editor.dlCheckOk") : (res.channel_status?.message || tk("editor.dlCheckBad")));
    } catch (e) {
      deleterErr = wording(e);
    } finally {
      deleterBusy = false;
      page.render();
    }
  }

  async function cancelPending(): Promise<void> {
    if (deleterBusy) return;
    deleterErr = null;
    deleterBusy = true;
    page.render();
    try {
      await admin<{ ok: boolean }>("POST", `${DELETER_PATH}/cancel`, {});
      notice("done", tk("editor.dlCanceled"));
      await load();
    } catch (e) {
      deleterErr = wording(e);
    } finally {
      deleterBusy = false;
      page.render();
    }
  }

  const confirmDisconnect = (): void => {
    ask({
      title: tk("editor.dlDisconnectTitle"),
      no: tk("editor.cancel"),
      yes: tk("editor.dlDisconnectYes"),
      danger: true,
    }).show(tk("editor.dlDisconnectText"), () => {
      if (deleterBusy) return;
      void (async () => {
        deleterErr = null;
        deleterBusy = true;
        page.render();
        try {
          await admin<DeleterDisconnectAnswer>("DELETE", DELETER_PATH);
          notice("done", tk("editor.dlDisconnected"));
          await load();
        } catch (e) {
          deleterErr = wording(e);
        } finally {
          deleterBusy = false;
          page.render();
        }
      })();
    });
  };

  function putStatus(g: Column, rw: number, cs: DeleterChannelStatus | null): void {
    if (!cs) return;
    g.put(infoRow(rw, tk("editor.dlChannel"), channelText(cs), !cs.ok));
    if (!cs.ok && cs.message) g.put(noteBlock(rw, cs.message, true));
  }

  function putPending(g: Column, rw: number, p: NonNullable<DeleterState["pending"]>): void {
    g.put(infoRow(rw, tk("editor.dlStep"), tk(p.step === "code" ? "editor.dlStepCodeShort" : "editor.dlStepPasswordShort")));
    if (p.phone_mask) g.put(infoRow(rw, tk("editor.dlPhone"), p.phone_mask));
    g.put(infoRow(rw, tk("editor.dlExpires"), formatLeft(pendingLeft(p.expires_in))));
  }

  function drawDeleter(col: Column, d: DeleterState): void {
    const w = page.w;
    const source = d.source ?? "none";
    const apiReady = d.api_ready !== false;
    const acc = d.account ?? null;
    const pending = d.pending ?? null;
    const cs = d.channel_status ?? null;

    col.space(E.group - E.gap);
    page.group(col, tk("editor.dlTitle"), (g, rw) => {
      if (!apiReady) g.put(noteBlock(rw, tk("editor.dlApiMissing"), true));
      if (source === "db") {
        g.put(infoRow(rw, tk("editor.dlStatus"), acc ? tk("editor.dlConnectedDb") : tk("editor.dlAccountUnknown")));
        if (acc) {
          g.put(infoRow(rw, tk("editor.dlAccount"), acc.username ? `@${acc.username}` : (acc.name || String(acc.tg_user_id))));
          if (acc.username || acc.name) g.put(infoRow(rw, tk("editor.dlAccountId"), String(acc.tg_user_id)));
          if (acc.phone_mask) g.put(infoRow(rw, tk("editor.dlPhone"), acc.phone_mask));
        }
        putStatus(g, rw, cs);
        if (acc?.last_error && acc.last_error !== cs?.message) g.put(noteBlock(rw, acc.last_error, true));
      } else if (source === "env") {
        g.put(infoRow(rw, tk("editor.dlStatus"), tk("editor.dlConnectedEnv")));
        putStatus(g, rw, cs);
        if (pending) putPending(g, rw, pending);
      } else if (pending) {
        g.put(infoRow(rw, tk("editor.dlStatus"), tk("editor.dlPending"), true));
        putPending(g, rw, pending);
        if (cs && !cs.ok) putStatus(g, rw, cs);
      } else {
        g.put(infoRow(rw, tk("editor.dlStatus"), tk("editor.dlNotConnected")));
        putStatus(g, rw, cs);
      }
    }, { hint: tk("editor.hintDeleter"), err: deleterErr });

    const resume = (): void => {
      if (!pending) return;
      openDeleterAuth({ step: pending.step, phoneMask: pending.phone_mask, expiresIn: pendingLeft(pending.expires_in), onChanged: () => void load() });
    };
    const btn = (label: string, kind: "gold" | "cap", fn: () => void): void =>
      void col.put(centred(w, textButton(label, kind, page.tap(fn), { h: E.act.addH, w, rowH: E.act.addH, off: deleterBusy }), E.act.addH));

    if (source === "db") {
      btn(tk("editor.dlCheck"), "cap", () => void checkRights());
      btn(tk("editor.dlDisconnect"), "cap", confirmDisconnect);
    } else if (source === "env") {
      btn(tk("editor.dlCheck"), "cap", () => void checkRights());
      if (pending) {
        btn(tk("editor.dlResume"), "gold", resume);
        btn(tk("editor.dlCancel"), "cap", () => void cancelPending());
      } else if (apiReady) {
        btn(tk("editor.dlConnect"), "gold", () => openDeleterAuth({ step: "phone", onChanged: () => void load() }));
      }
    } else if (pending) {
      btn(tk("editor.dlResume"), "gold", resume);
      btn(tk("editor.dlCancel"), "cap", () => void cancelPending());
    } else if (apiReady) {
      btn(tk("editor.dlConnect"), "gold", () => openDeleterAuth({ step: "phone", onChanged: () => void load() }));
    }
  }

  function draw(col: Column): void {
    const w = page.w;
    if (!counts) {
      if (!err) return void col.put(noteBlock(w, tk("net.loading")));
      col.put(errorBlock(w, err));
      return void col.put(centred(w, textButton(tk("editor.moneyRetry"), "gold", page.tap(() => void load())), E.row.h));
    }
    const c = counts;
    page.group(col, tk("editor.pkTitle"), (g, rw) => {
      g.put(infoRow(rw, tk("editor.pkTotal"), num(c.total)));
      g.put(infoRow(rw, tk("editor.pkManual"), num(c.manual)));
      g.put(infoRow(rw, tk("editor.pkAuto"), num(c.auto)));
      g.put(infoRow(rw, tk("editor.pkMissing"), num(c.missing), c.missing > 0));
      g.put(infoRow(rw, tk("editor.pkOff"), num(c.off)));
    }, { hint: tk("editor.hintPeeks") });

    col.put(centred(w, textButton(tk("editor.pkOpen"), "gold", page.tap(() => launch("all")), { h: E.act.addH, w, rowH: E.act.addH, off: c.total === 0 }), E.act.addH));
    if (c.auto > 0) col.put(centred(w, textButton(tk("editor.pkOpenAuto", { n: c.auto }), "cap", page.tap(() => launch("auto")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));
    if (c.manual > 0) col.put(centred(w, textButton(tk("editor.pkOpenManual", { n: c.manual }), "cap", page.tap(() => launch("manual")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));
    if (c.missing > 0) col.put(centred(w, textButton(tk("editor.pkOpenMissing", { n: c.missing }), "cap", page.tap(() => launch("missing")), { h: E.act.addH, w, rowH: E.act.addH }), E.act.addH));

    if (deleter?.main_admin === true) drawDeleter(col, deleter);
  }

  void load();
  return page;
}
