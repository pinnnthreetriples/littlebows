// The tab «НАСТРОЙКИ»: the wheel for the players (on or off, what its free tries really gave), «Сапёр» for them, the price of a try in dollars, the
// reminder, the bonus for days in a row and the hidden limits of the free game. Every field saves itself when it is settled.
import {
  admin, CAP_MAX, CENTS_MAX, GAMES_PATH, HOUR_MAX, LIMITS, SETTINGS_PATH, wording,
  type EditorState, type GameInfo, type Limit, type Settings,
} from "../../services/admin";
import { el, tk } from "../../ui/dom/parts";
import { toast } from "../../ui/dom/toast";
import { block, onOff, type Block } from "./block";
import { numberField, type NumberField } from "./fields";
import { dollars, richText } from "./fmt";

const LABEL: Record<Limit, string> = { week_video_cap: "editor.limitWeek", day_bonus_cap: "editor.limitDay", week_video_budget: "editor.limitBudget" };

/** Saves one change of a card: a word says it is saved; on a refusal the card shows what the server has and says why. */
async function save(card: Block, job: () => Promise<void>, back: () => void): Promise<void> {
  card.busy(true);
  card.fail(null);
  try {
    await job();
    toast(tk("editor.saved"));
  } catch (e) {
    card.fail(wording(e));
  } finally {
    back();
    card.busy(false);
  }
}

function wheelCard(state: EditorState): HTMLElement {
  let game = state.games.find((g) => g.kind === "wheel");
  const week = el("p", "dm-note");
  const hidden = el("p", "dm-note ed-warn", tk("editor.notPlayable"));
  const paint = (): void => {
    if (!game) return;
    sw.set(game.enabled);
    if (game.week_plays) richText(week, "editor.week", { v: game.week_videos, p: game.week_plays });
    else week.textContent = tk("editor.weekNone");
    hidden.hidden = !game.enabled || state.pool.playable;
  };
  const sw = onOff({
    aria: tk("editor.setWheel"),
    value: !!game?.enabled,
    onChange: (enabled) =>
      void save(card, async () => void (game = (await admin<{ game: GameInfo }>("PATCH", `${GAMES_PATH}/${game?.id}`, { enabled })).game), paint),
  });
  const card = block(tk("editor.setWheel"), sw.el, week, hidden);
  card.el.hidden = !game;
  paint();
  return card.el;
}

export function buildSettings(state: EditorState): { el: HTMLElement } {
  let now: Settings = state;
  const root = el("section", "ed-sec ed-settings");
  const send = (card: Block, patch: Record<string, number | boolean>): void =>
    void save(card, async () => void (now = await admin<Settings>("PATCH", SETTINGS_PATH, patch)), paint);

  const open = onOff({ aria: tk("editor.setSapper"), value: now.sapper_enabled, onChange: (on) => send(sapper, { sapper_enabled: on }) });
  const sapper = block(tk("editor.setSapper"), el("p", "dm-note", tk("editor.sapperNote")), open.el);

  const cents: NumberField = numberField({
    label: tk("editor.cents"), min: 1, max: CENTS_MAX, aria: tk("editor.setTries"),
    onInput: (n) => cents.setHint(n === null ? "" : dollars(n)),
    onCommit: (n) => send(price, { price_cents: n }),
  });
  const price = block(tk("editor.setTries"), cents.el, el("p", "dm-note", tk("editor.starsNote")));

  const remind = onOff({ aria: tk("editor.setReminder"), value: now.reminder_enabled, onChange: (on) => send(reminder, { reminder_enabled: on }) });
  const hour = numberField({ label: tk("editor.hour"), hint: tk("editor.hourHint"), min: 0, max: HOUR_MAX, onCommit: (n) => send(reminder, { reminder_hour: n }) });
  const reminder = block(tk("editor.setReminder"), el("p", "dm-note", tk("editor.reminderNote")), remind.el, hour.el);

  const days = onOff({ aria: tk("editor.setStreak"), value: now.streak_enabled, onChange: (on) => send(streak, { streak_enabled: on }) });
  const streak = block(tk("editor.setStreak"), el("p", "dm-note", tk("editor.streakNote")), days.el);

  const caps = LIMITS.map((k) => ({ k, field: numberField({ label: tk(LABEL[k]), min: 0, max: CAP_MAX, onCommit: (n) => send(limits, { [k]: n }) }) }));
  const limits = block(tk("editor.setLimits"), el("p", "dm-note", tk("editor.limitsNote")), ...caps.map((c) => c.field.el));

  // a field the owner is typing in is not overwritten by an answer about another one
  const sync = (f: NumberField, v: number): void => {
    if (document.activeElement !== f.input || f.get() === null) f.set(v);
  };
  function paint(): void {
    open.set(now.sapper_enabled);
    sync(cents, now.tries.price_cents);
    cents.setHint(dollars(now.tries.price_cents));
    remind.set(now.reminder_enabled);
    sync(hour, now.reminder_hour);
    days.set(now.streak_enabled);
    for (const c of caps) sync(c.field, now.limits[c.k]);
  }
  paint();
  root.append(wheelCard(state), sapper.el, price.el, reminder.el, streak.el, limits.el);
  return { el: root };
}
