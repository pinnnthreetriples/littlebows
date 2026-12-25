// The tab «НАСТРОЙКИ», four groups: all the chances at once (set.ts), the games (the wheel and «Сапёр» for the players, what the
// wheel's free tries really gave), the tries (the price of one in cents, the reminder and its hour, the gifts for days in a row) and
// the hidden limits of the free game. Every setting saves itself; a refusal of the server stands under its group.
import { editorLook } from "../../design/parts/editor";
import {
  admin, CAP_MAX, CENTS_MAX, GAMES_PATH, HOUR_MAX, SET_PATH, SETTINGS_PATH, setsPrices, wording,
  type EditorState, type GameInfo, type Settings,
} from "../../services/admin";
import type { SetAnswer } from "../../services/economySet";
import { notice, noticeError } from "../../ui/notice";
import { dollars } from "./fmt";
import { centred, infoRow, noteBlock, textButton, tk } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";
import { openSet } from "./set";

const E = editorLook.px;

type Group = "games" | "tries" | "limits";

/** `set`: the numbers of a whole set, and whether there is one to go back to */
export function buildSettings(state: EditorState, set: SetAnswer, width: number, host: Host): Tab {
  let now: Settings = state;
  let game = state.games.find((g) => g.kind === "wheel");
  let err: { at: Group; text: string } | null = null;
  const page = new Page(width, host, draw);

  /** one change: the tab waits for the answer; a refusal stands under the group */
  async function send(at: Group, job: () => Promise<void>): Promise<void> {
    page.busy(true);
    err = null;
    try {
      await job();
      notice("done", tk("editor.saved"));
    } catch (e) {
      err = { at, text: wording(e) };
    } finally {
      page.busy(false);
      page.render();
    }
  }
  const patch = (at: Group, body: Record<string, number | boolean>): void => void send(at, async () => void (now = await admin<Settings>("PATCH", SETTINGS_PATH, body)));
  const said = (at: Group): string | null => (err?.at === at ? err.text : null);

  /** the sheet of a whole set, over the numbers of this moment: another tab may have changed them since */
  async function whole(back: boolean): Promise<void> {
    if (!(await host.mayLeave())) return;
    page.busy(true);
    try {
      const fresh = await admin<SetAnswer>("GET", SET_PATH);
      if (!page.root.destroyed) openSet(fresh, back ? fresh.before : null, host.reload);
    } catch (e) {
      noticeError(e);
    } finally {
      if (!page.root.destroyed) page.busy(false);
    }
  }

  function draw(col: Column): void {
    page.group(col, tk("editor.allTitle"), (c, rw) => {
      const row = (text: string, kind: "gold" | "cap", back: boolean): void => void c.put(centred(rw, textButton(text, kind, page.tap(() => void whole(back)), { h: E.act.addH, w: rw, rowH: E.act.addH }), E.act.addH));
      row(tk("editor.allPaste"), "gold", false);
      if (!set.before) return;
      c.space(E.gap);
      row(tk("editor.allBack"), "cap", true);
    }, { hint: tk("editor.hintAll") });

    page.group(col, tk("editor.setGames"), (c, rw) => {
      const wheel = game;
      if (wheel) {
        page.toggle(c, rw, {
          id: "wheel", title: tk("editor.setWheel"), hint: tk("editor.hintWheel"), value: wheel.enabled,
          set: (enabled) => void send("games", async () => void (game = (await admin<{ game: GameInfo }>("PATCH", `${GAMES_PATH}/${wheel.id}`, { enabled })).game)),
        });
        c.put(infoRow(rw, tk("editor.week"), wheel.week_plays ? tk("editor.weekOf", { v: wheel.week_videos, p: wheel.week_plays }) : tk("editor.weekNone")));
        if (wheel.enabled && !state.pool.playable) c.put(noteBlock(rw, tk("editor.notPlayable"), true));
      }
      page.toggle(c, rw, { id: "sapper", title: tk("editor.setSapper"), hint: tk("editor.hintSapper"), value: now.sapper_enabled, set: (on) => patch("games", { sapper_enabled: on }) });
    }, { err: said("games") });

    page.group(col, tk("editor.setTries"), (c, rw) => {
      if (setsPrices(state)) {
        page.number(c, rw, {
          id: "cents", title: tk("editor.cents"), sheet: tk("editor.centsShort"), hint: tk("editor.hintCents"), value: now.tries.price_cents, min: 1, max: CENTS_MAX,
          note: dollars(now.tries.price_cents), mid: true, set: (n) => patch("tries", { price_cents: n }),
        });
      } else {
        c.put(infoRow(rw, tk("editor.cents"), String(now.tries.price_cents)));
        c.put(noteBlock(rw, tk("editor.pricesMain")));
      }
      page.toggle(c, rw, { id: "reminder", title: tk("editor.setReminder"), hint: tk("editor.hintReminder"), value: now.reminder_enabled, set: (on) => patch("tries", { reminder_enabled: on }) });
      page.number(c, rw, {
        id: "hour", title: tk("editor.hour"), sheet: tk("editor.hourShort"), hint: tk("editor.hintHour"), value: now.reminder_hour, min: 0, max: HOUR_MAX,
        set: (n) => patch("tries", { reminder_hour: n }),
      });
      page.toggle(c, rw, { id: "streak", title: tk("editor.setStreak"), hint: tk("editor.hintStreak"), value: now.streak_enabled, set: (on) => patch("tries", { streak_enabled: on }) });
    }, { err: said("tries") });

    page.group(col, tk("editor.setLimits"), (c, rw) => {
      const L = now.limits, limit = (id: keyof typeof L, title: string, hint: string): void =>
        page.number(c, rw, { id, title, sheet: tk("editor.limitShort"), hint, value: L[id], min: 0, max: CAP_MAX, set: (n) => patch("limits", { [id]: n }) });
      limit("week_video_cap", tk("editor.limitWeek"), tk("editor.hintLimitWeek"));
      limit("day_bonus_cap", tk("editor.limitDay"), tk("editor.hintLimitDay"));
      limit("week_video_budget", tk("editor.limitBudget"), tk("editor.hintLimitBudget"));
    }, { err: said("limits") });
  }

  page.render();
  return page;
}
