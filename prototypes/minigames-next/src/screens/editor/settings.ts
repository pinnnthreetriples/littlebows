// The tab «НАСТРОЙКИ», three groups: the games (the owner's practice, the wheel and «Сапёр» for the players, what the wheel's free tries really gave),
// the tries (the price of one in cents, the reminder and its hour, the bonus for days in a row) and the hidden limits of the free
// game. Every setting saves itself; a refusal of the server stands under its group.
import {
  admin, CAP_MAX, CENTS_MAX, GAMES_PATH, HOUR_MAX, JACKPOT_FIELD, JACKPOT_NUMBERS, SETTINGS_PATH, wording,
  type EditorState, type GameInfo, type Settings,
} from "../../services/admin";
import { inPractice, setPractice } from "../../services/game";
import { toast } from "../../ui/dom/toast";
import { dollars } from "./fmt";
import { infoRow, noteBlock, tk } from "./kit";
import { Page, type Column, type Host, type Tab } from "./page";

type Group = "games" | "tries" | "limits" | "jackpot";
/** the jackpot's numbers: [name, the sheet's short name, hint] */
const JACKPOT_TEXT = {
  fee_pct: ["editor.jackpotFee", "editor.jackpotFeeShort", "editor.hintJackpotFee"],
  odds: ["editor.jackpotOdds", "editor.jackpotOddsShort", "editor.hintJackpotOdds"],
  seed: ["editor.jackpotSeed", "editor.jackpotSeedShort", "editor.hintJackpotSeed"],
  least: ["editor.jackpotLeast", "editor.jackpotLeastShort", "editor.hintJackpotLeast"],
  cap: ["editor.jackpotCap", "editor.jackpotCapShort", "editor.hintJackpotCap"],
  reserve_pct: ["editor.jackpotReserve", "editor.jackpotReserveShort", "editor.hintJackpotReserve"],
} as const;

export function buildSettings(state: EditorState, width: number, host: Host): Tab {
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
      toast(tk("editor.saved"));
    } catch (e) {
      err = { at, text: wording(e) };
    } finally {
      page.busy(false);
      page.render();
    }
  }
  const patch = (at: Group, body: Record<string, number | boolean>): void => void send(at, async () => void (now = await admin<Settings>("PATCH", SETTINGS_PATH, body)));
  const said = (at: Group): string | null => (err?.at === at ? err.text : null);

  function draw(col: Column): void {
    page.group(col, tk("editor.setGames"), (c, rw) => {
      // the owner's practice lives on this page alone (services/game.ts): no server is asked to change anything
      page.toggle(c, rw, {
        id: "practice", title: tk("editor.setPractice"), hint: tk("editor.hintPractice"), value: inPractice(),
        set: (on) => void setPractice(on).then(() => {
          toast(tk(on ? "editor.practiceOn" : "editor.practiceOff"));
          page.render();
        }),
      });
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
      page.number(c, rw, {
        id: "cents", title: tk("editor.cents"), sheet: tk("editor.centsShort"), hint: tk("editor.hintCents"), value: now.tries.price_cents, min: 1, max: CENTS_MAX,
        note: dollars(now.tries.price_cents), mid: true, set: (n) => patch("tries", { price_cents: n }),
      });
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

    page.group(col, tk("editor.setJackpot"), (c, rw) => {
      const J = now.jackpot;
      page.toggle(c, rw, { id: "jackpot", title: tk("editor.jackpotOn"), hint: tk("editor.hintJackpotOn"), value: J.enabled, set: (on) => patch("jackpot", { jackpot_enabled: on }) });
      for (const id of JACKPOT_NUMBERS) {
        const [title, sheet, hint] = JACKPOT_TEXT[id];
        page.number(c, rw, {
          id: `jackpot:${id}`, title: tk(title), sheet: tk(sheet), hint: tk(hint), value: J[id],
          min: J.ranges[id][0], max: J.ranges[id][1], mid: true, set: (n) => patch("jackpot", { [JACKPOT_FIELD[id]]: n }),
        });
      }
      c.put(infoRow(rw, tk("editor.jackpotPool"), String(J.pool)));
      c.put(infoRow(rw, tk("editor.jackpotReserveNow"), String(J.reserve)));
      c.put(infoRow(rw, tk("editor.jackpotSeeded"), String(J.seeded)));
    }, { hint: tk("editor.hintJackpot"), err: said("jackpot") });
  }

  page.render();
  return page;
}
