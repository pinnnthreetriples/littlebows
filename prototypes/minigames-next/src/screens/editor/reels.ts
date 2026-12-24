// The tab «БАРАБАНЫ»: the chances of the slot game, its switches and limits, and what its spins really gave. Three parts under one
// strip; the first two share one draft and one «СОХРАНИТЬ», which writes everything at once (PUT /api/admin/reels) after the sheet
// «было → станет». The numbers of the first part come from the server for every draft, before a save (POST …/check: the same code
// that saves). Only the main admin changes anything here: the others read. Prizes and pictures are added in the bot.
import { nextFrame } from "../../core/loop";
import { editorLook } from "../../design/parts/editor";
import { admin, setsPrices, wording } from "../../services/admin";
import { ApiError } from "../../services/api";
import {
  bodyOf, draftOf, rebase, reelChanges, REELS_CHECK, REELS_PATH, samePrizes, saveOf, SETTING_NAMES, settingText, SWITCHES,
  type ReelNumber, type ReelsDraft, type ReelsState, type ReelSwitch, type Verdict,
} from "../../services/reelsTable";
import { num } from "../../services/i18n";
import { openChanges } from "./changes";
import { one, pct } from "./fmt";
import { centred, errorBlock, infoRow, noteBlock, segments, textButton, tk } from "./kit";
import { card, Page, type Column, type Host, type Tab } from "./page";
import { oddsPart } from "./reelsOdds";
import { spinsPart } from "./reelsSpins";

const E = editorLook.px;
type Part = "odds" | "limits" | "spins";
const PARTS: { id: Part; text: string }[] = [{ id: "odds", text: "editor.reelsOdds" }, { id: "limits", text: "editor.reelsLimits" }, { id: "spins", text: "editor.reelsSpins" }];
const HINTS: Record<ReelNumber | ReelSwitch, string> = {
  reels_enabled: "editor.hintReelsOn", reels_gears_enabled: "editor.hintReelsGears", reels_week_stars_cap: "editor.hintReelsWeekStars", reels_week_video_cap: "editor.hintReelsWeekVideos",
  reels_day_tries_cap: "editor.hintReelsDayTickets", reels_big_stars: "editor.hintReelsBig", reels_fund_pct: "editor.hintReelsPct",
};
/** shorter names for the ribbon of the number sheet */
const SHORT: Record<ReelNumber, string> = {
  reels_week_stars_cap: "editor.reelsStarsShort", reels_week_video_cap: "editor.reelsVideosShort", reels_day_tries_cap: "editor.reelsTicketsShort",
  reels_big_stars: "editor.reelsBigShort", reels_fund_pct: "editor.reelsPctShort",
};
const CAPS: ReelNumber[] = ["reels_week_stars_cap", "reels_week_video_cap", "reels_day_tries_cap"];
const BIG: ReelNumber[] = ["reels_big_stars", "reels_fund_pct"];
/** the table is another by now than the one the page was drawn from: it is read again */
const isOther = (e: unknown): boolean => e instanceof ApiError && e.code === "reels_changed";
const same = (a: ReelsDraft, b: ReelsDraft): boolean => JSON.stringify(a) === JSON.stringify(b);

export function buildReels(width: number, host: Host): Tab {
  let now: ReelsState | null = null;
  let saved: ReelsDraft | null = null, d: ReelsDraft | null = null;
  /** what the server says of the draft; null: it is being asked */
  let verdict: Verdict | null = null;
  /** `err`: a request failed; `told`: what became of the owner's changes, said until they change something again */
  let err: string | null = null, told: string | null = null, part: Part = "odds", asked = 0, reading = 0;
  const dirty = (): boolean => !!d && !!saved && !same(d, saved);
  const page = new Page(width, host, draw, dirty);
  const spins = spinsPart(page);
  const odds = oddsPart(page, { state: () => now!, draft: () => d!, verdict: () => verdict, main: () => setsPrices(now!), judge, change: (next) => change(next) });

  /** The server's answer is what is there now; what the owner has changed since `base` is put on top of it and judged anew. */
  async function take(answer: ReelsState, base: ReelsDraft): Promise<void> {
    const mine = now && d && !same(d, base) ? rebase(d, base, now, answer) : null;
    if (mine && !samePrizes(now!, answer)) told = tk("editor.reelsOther");
    now = answer;
    saved = draftOf(answer);
    d = mine ?? draftOf(answer);
    asked++;
    reading++;
    verdict = answer.verdict;
    err = null;
    const judged = dirty() ? ask() : null;
    page.render();
    await judged;
  }
  function judge(draft: ReelsDraft): Promise<Verdict> {
    return admin<Verdict>("POST", REELS_CHECK, bodyOf(draft, now!));
  }
  /** the draft's figures; an answer about an earlier draft is dropped */
  async function ask(): Promise<void> {
    const n = ++asked;
    verdict = null;
    err = null;
    try {
      const said = await judge(d!);
      if (n === asked) verdict = said;
    } catch (e) {
      if (n === asked && isOther(e)) return load();
      if (n === asked) err = wording(e);
    }
    if (n === asked) page.render();
  }
  function change(next: ReelsDraft): void {
    d = next;
    told = null;
    void ask();
    page.render();
  }
  /** Reads the table again; the owner's changes stay. An answer older than what is here by now is dropped. */
  async function load(): Promise<void> {
    const n = ++reading;
    err = null;
    page.again();
    try {
      const answer = await admin<ReelsState>("GET", REELS_PATH);
      if (n === reading) await take(answer, saved ?? draftOf(answer));
    } catch (e) {
      if (n !== reading) return;
      err = wording(e);
      page.render();
    }
  }
  async function save(): Promise<void> {
    page.busy(true);
    await load();
    await nextFrame(); // the page has just been drawn anew: the sheet does not open in the same frame
    page.busy(false);
    if (dirty() && verdict && !verdict.refusal && !err) confirm();
  }
  function confirm(): void {
    let was = now!, next = d!, answer: ReelsState | null = null;
    const list = (): void => sheet.show(reelChanges(was, next));
    const sheet = openChanges({
      title: tk("editor.reelsSaveTitle"), yes: tk("editor.save"),
      send: async () => {
        try {
          answer = await admin<ReelsState>("PUT", REELS_PATH, saveOf(next, was));
        } catch (e) {
          if (isOther(e)) {
            // the refusal is said over the list of what a save would change now
            await load();
            was = now!;
            next = d!;
            if (dirty()) list();
            else sheet.close();
          }
          throw e;
        }
      },
      // the owner may have closed the sheet and changed more while the save ran
      done: () => {
        if (!answer) return void load();
        told = null;
        void take(answer, next);
      },
    });
    list();
  }

  // ------------------------------------------------------------------ the limits and the switches
  function toggleLine(c: Column, rw: number, key: ReelSwitch): void {
    if (!setsPrices(now!)) return void c.put(infoRow(rw, tk(SETTING_NAMES[key]), settingText(key, d!.settings[key])));
    page.toggle(c, rw, { id: key, title: tk(SETTING_NAMES[key]), hint: tk(HINTS[key]), value: d!.settings[key], set: (on) => change({ ...d!, settings: { ...d!.settings, [key]: on } }) });
  }
  function numberLine(c: Column, rw: number, key: ReelNumber): void {
    const value = d!.settings[key], [min, max] = now!.ranges[key], said = settingText(key, value);
    if (!setsPrices(now!)) return void c.put(infoRow(rw, tk(SETTING_NAMES[key]), said));
    // the word for a 0 stands before its box
    const note = value || said === num(value) ? undefined : said;
    page.number(c, rw, { id: key, title: tk(SETTING_NAMES[key]), sheet: tk(SHORT[key]), hint: tk(HINTS[key]), value, min, max, note, set: (n) => change({ ...d!, settings: { ...d!.settings, [key]: n } }) });
  }
  function limits(col: Column): void {
    const s = now!, week = s.week;
    page.group(col, tk("editor.reelsGame"), (c, rw) => SWITCHES.forEach((key) => toggleLine(c, rw, key)));
    page.group(col, tk("editor.reelsCaps"), (c, rw) => CAPS.forEach((key) => numberLine(c, rw, key)), { hint: tk("editor.hintReelsCaps") });
    page.group(col, tk("editor.reelsBigs"), (c, rw) => {
      BIG.forEach((key) => numberLine(c, rw, key));
      c.put(infoRow(rw, tk("editor.reelsFund"), num(s.fund), s.fund < 0));
    }, { hint: tk("editor.hintReelsFund") });
    page.group(col, tk("editor.reelsWeek"), (c, rw) => {
      c.put(infoRow(rw, tk("editor.reelsRatio"), week.bought ? one(week.free / week.bought) : "—"));
      c.put(infoRow(rw, tk("editor.reelsIncome"), num(week.income)));
      c.put(infoRow(rw, tk("editor.reelsGiven"), num(week.given)));
      c.put(infoRow(rw, tk("editor.reelsShare"), week.income ? pct(week.given / week.income) : "—", week.given > week.income));
    }, { hint: tk("editor.hintReelsWeek") });
  }

  // ------------------------------------------------------------------ the page
  /** the refusal and the button; an admin who only reads gets no «СОХРАНИТЬ» */
  function foot(col: Column): void {
    const w = page.w;
    // what became of the changes, and under it why the button is grey
    for (const why of err ? [err] : [told, verdict?.refusal]) if (why) col.put(errorBlock(w, why));
    if (err) col.put(centred(w, textButton(tk("editor.moneyRetry"), "cap", page.tap(() => void load()), { h: E.act.addH, minW: E.act.addMinW, rowH: E.act.addH }), E.act.addH));
    if (!setsPrices(now!)) return;
    const off = !dirty() || !verdict || !!verdict.refusal;
    col.put(centred(w, textButton(tk("editor.save"), "gold", page.tap(() => void save()), { h: E.act.addH, w, rowH: E.act.addH, off }), E.act.addH));
  }
  function draw(col: Column): void {
    const w = page.w;
    if (!now) {
      if (!err) return void col.put(noteBlock(w, tk("editor.moneyLoading")));
      col.put(errorBlock(w, err));
      return void col.put(centred(w, textButton(tk("editor.moneyRetry"), "gold", page.tap(() => void load())), E.row.h));
    }
    col.put(segments(w, E.seg.h, PARTS.map((x) => ({ id: x.id, text: tk(x.text) })), part, (id) => {
      if (host.moved()) return;
      part = id;
      if (id === "spins") spins.open();
      page.again();
    }));
    if (part === "spins") return spins.draw(col);
    if (!setsPrices(now)) col.put(card(w, (c, rw) => c.put(noteBlock(rw, tk("editor.reelsMain"), true))));
    if (part === "odds") odds(col);
    else limits(col);
    foot(col);
  }

  page.render();
  void load();
  return Object.assign(page, {
    shown() {
      told = null;
      void load();
      if (part === "spins") spins.open();
    },
  });
}
